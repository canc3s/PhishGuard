"""Client for the theHarvester restfulHarvest microservice."""
import asyncio
import httpx
from app.config import settings


async def run_harvest(domain: str, sources: str, limit: int = 500) -> dict:
    """Run each source separately and return aggregated results with per-email source tracking."""
    domain = domain.strip()
    source_list = [s.strip() for s in sources.split(",") if s.strip()]

    async def query_source(client: httpx.AsyncClient, source: str) -> tuple[str, list[str]]:
        params = [("domain", domain), ("limit", limit), ("source", source)]
        try:
            resp = await client.get(f"{settings.harvester_url}/query", params=params)
            resp.raise_for_status()
            data = resp.json()
            return source, [e for e in data.get("emails", []) if e]
        except Exception:
            return source, []

    async with httpx.AsyncClient(timeout=300) as client:
        results = await asyncio.gather(*[query_source(client, s) for s in source_list])

    # Build per-email source map (first source wins; track all)
    email_sources: dict[str, str] = {}
    for source, emails in results:
        for email in emails:
            if email not in email_sources:
                email_sources[email] = source

    all_emails = list(email_sources.keys())
    return {"emails": all_emails, "email_sources": email_sources}


async def get_supported_sources() -> list[str]:
    """Return the list of sources supported by the harvester service."""
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(f"{settings.harvester_url}/sources")
        resp.raise_for_status()
        return resp.json().get("sources", [])
