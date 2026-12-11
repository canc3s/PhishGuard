from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import SendingProfile
from app.schemas.sending_profile import SendingProfileCreate, SendingProfileOut, SendingProfileUpdate
from app.services.auth import get_current_user
from app.services.crypto import encrypt, decrypt

router = APIRouter(prefix="/sending-profiles", tags=["sending-profiles"])


@router.get("/", response_model=list[SendingProfileOut])
async def list_profiles(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(select(SendingProfile).order_by(SendingProfile.id))).scalars().all()
    return rows


@router.post("/", response_model=SendingProfileOut, status_code=201)
async def create_profile(
    body: SendingProfileCreate,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    profile = SendingProfile(
        **{k: v for k, v in body.model_dump().items() if k != "password"},
        encrypted_password=encrypt(body.password),
    )
    db.add(profile)
    await db.commit()
    await db.refresh(profile)
    return profile


@router.get("/{pid}", response_model=SendingProfileOut)
async def get_profile(pid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    p = await db.get(SendingProfile, pid)
    if not p:
        raise HTTPException(404, "Not found")
    return p


@router.put("/{pid}", response_model=SendingProfileOut)
async def update_profile(
    pid: int,
    body: SendingProfileUpdate,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    p = await db.get(SendingProfile, pid)
    if not p:
        raise HTTPException(404, "Not found")
    for k, v in body.model_dump(exclude_none=True).items():
        if k == "password":
            p.encrypted_password = encrypt(v)
        else:
            setattr(p, k, v)
    await db.commit()
    await db.refresh(p)
    return p


@router.delete("/{pid}", status_code=204)
async def delete_profile(pid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    p = await db.get(SendingProfile, pid)
    if not p:
        raise HTTPException(404, "Not found")
    await db.delete(p)
    await db.commit()


@router.post("/{pid}/test")
async def test_profile(pid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    from app.services.email_sender import send_email
    p = await db.get(SendingProfile, pid)
    if not p:
        raise HTTPException(404, "Not found")
    try:
        send_email(p, p.from_address, "SMTP Test", "<p>Test OK</p>", "Test OK")
        return {"ok": True}
    except Exception as e:
        raise HTTPException(400, str(e))
