"""
Email deduplication service.
Supports exact dedup and cross-domain same-prefix dedup.
"""
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.employee import Employee
from app.models.target import Target
from app.services.email_cleaner import clean_email_tokens

_T5_PLACEHOLDER = "新T5部门联系管理员更新上级部门"


def normalize_local(email: str) -> str:
    return email.split("@")[0].lower()


def best_dept_values(t1: str, t2: str, t3: str, t4: str) -> str:
    """Return the most specific non-placeholder department from t4→t3→t2→t1."""
    for val in (t4, t3, t2, t1):
        if val and val.strip() != _T5_PLACEHOLDER:
            return val.strip()
    return ""


def best_dept(emp: Employee) -> str:
    return best_dept_values(emp.t1 or "", emp.t2 or "", emp.t3 or "", emp.t4 or "")


async def dedup_and_insert_targets(
    session: AsyncSession,
    group_id: int,
    targets_data: list[dict],
    cross_domain: bool = True,
) -> dict:
    """
    Insert targets into group with deduplication.
    Returns {"inserted": N, "exact_dupes": N, "cross_domain_dupes": N, "invalid": [...]}
    """
    inserted = exact_dupes = cross_dupes = 0
    all_invalid: list[str] = []

    # Expand: each raw email string may contain multiple tokens
    expanded: list[dict] = []
    for t in targets_data:
        valid_emails, bad_tokens = clean_email_tokens(t.get("email", ""))
        all_invalid.extend(bad_tokens)
        for email in valid_emails:
            expanded.append({**t, "email": email})

    # Bulk-fetch matching employees so we can enrich targets in one round-trip.
    # clean_email_tokens already lowercases, and employees are stored lowercase too.
    # Chunk to stay under asyncpg's Int16 bind-parameter limit (~32767).
    expanded_emails = [t["email"] for t in expanded]
    emp_map: dict[str, Employee] = {}   # keyed by email
    user_emp_map: dict[str, Employee] = {}  # keyed by user (email prefix), fallback
    CHUNK = 32000
    for i in range(0, len(expanded_emails), CHUNK):
        chunk = expanded_emails[i : i + CHUNK]
        emps = (await session.execute(
            select(Employee).where(Employee.email.in_(chunk))
        )).scalars().all()
        emp_map.update({e.email: e for e in emps})

    # For emails not matched by exact lookup, build a fallback map keyed by user prefix.
    unmatched_users = {
        t["email"].split("@")[0]
        for t in expanded
        if t["email"] not in emp_map
    }
    if unmatched_users:
        users_list = list(unmatched_users)
        for i in range(0, len(users_list), CHUNK):
            chunk = users_list[i : i + CHUNK]
            emps = (await session.execute(
                select(Employee).where(Employee.user.in_(chunk))
            )).scalars().all()
            user_emp_map.update({e.user: e for e in emps})

    for t in expanded:
        email = t["email"]  # already cleaned + lowercased by clean_email_tokens
        local = normalize_local(email)

        # 1. Exact dedup within group
        existing = (
            await session.execute(
                select(Target).where(
                    Target.group_id == group_id,
                    Target.email == email,
                    Target.dedup_canonical_id.is_(None),
                )
            )
        ).scalar_one_or_none()
        if existing:
            exact_dupes += 1
            continue

        # 2. Cross-domain dedup: find canonical record with same local-part
        canonical_id = None
        if cross_domain:
            canonical = (
                await session.execute(
                    select(Target).where(
                        Target.group_id == group_id,
                        Target.normalized_local == local,
                        Target.dedup_canonical_id.is_(None),
                    )
                )
            ).scalars().first()
            if canonical:
                canonical_id = canonical.id
                cross_dupes += 1

        first_name = t.get("first_name", "")
        last_name = t.get("last_name", "")
        department = t.get("department", "")

        # Enrich from employee data when fields are blank
        emp = emp_map.get(email) or user_emp_map.get(email.split("@")[0])
        if emp:
            if not first_name:
                first_name = emp.username or ""
            if not department:
                department = best_dept(emp)

        target = Target(
            group_id=group_id,
            email=email,
            first_name=first_name,
            last_name=last_name,
            department=department,
            normalized_local=local,
            source=t.get("source", "manual"),
            dedup_canonical_id=canonical_id,
        )
        session.add(target)
        inserted += 1

    await session.commit()
    return {
        "inserted": inserted,
        "exact_dupes": exact_dupes,
        "cross_domain_dupes": cross_dupes,
        "invalid": all_invalid,
    }
