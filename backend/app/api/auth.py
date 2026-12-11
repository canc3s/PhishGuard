from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
import secrets

from app.database import get_db
from app.models.user import User
from app.schemas.user import Token, UserOut
from app.services.auth import create_access_token, get_current_user, verify_password
from app.services.cas_auth import cas_enabled, get_cas_login_url, validate_cas_ticket

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/config")
async def auth_config():
    return {
        "cas_enabled": cas_enabled(),
        "cas_login_url": "/api/auth/cas/login" if cas_enabled() else "",
    }


@router.post("/token", response_model=Token)
async def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db),
):
    if cas_enabled():
        raise HTTPException(status_code=403, detail="密码登录已禁用，请使用企业 SSO 登录")
    user = (await db.execute(select(User).where(User.username == form_data.username))).scalar_one_or_none()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect credentials")
    token = create_access_token({"sub": user.username})
    return {"access_token": token}


@router.get("/cas/login")
async def cas_login(request: Request):
    if not cas_enabled():
        raise HTTPException(503, "CAS 未配置")
    return RedirectResponse(get_cas_login_url(request))


@router.get("/cas/callback")
async def cas_callback(ticket: str, request: Request, db: AsyncSession = Depends(get_db)):
    if not cas_enabled():
        raise HTTPException(503, "CAS 未配置")

    username = await validate_cas_ticket(ticket, request)
    if not username:
        raise HTTPException(401, "CAS ticket 验证失败")

    # Check whitelist
    from sqlalchemy import text
    row = (await db.execute(
        text("SELECT value FROM system_settings WHERE key = 'auth_whitelist'")
    )).fetchone()
    whitelist_raw = (row[0] if row and row[0] else "").strip()
    if not whitelist_raw:
        raise HTTPException(403, "访问白名单为空，请联系管理员")
    allowed = {u.strip() for u in whitelist_raw.splitlines() if u.strip()}
    if username not in allowed:
        raise HTTPException(403, f"用户 {username} 不在访问白名单中")

    # Upsert user record so JWT sub resolves correctly
    user = (await db.execute(select(User).where(User.username == username))).scalar_one_or_none()
    if not user:
        user = User(username=username, hashed_password=secrets.token_hex(32))
        db.add(user)
        await db.commit()

    token = create_access_token({"sub": username})
    return RedirectResponse(f"/#token={token}")


@router.get("/me", response_model=UserOut)
async def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.post("/api-token/regenerate")
async def regenerate_api_token(current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    token = secrets.token_urlsafe(32)
    current_user.api_key = token
    await db.commit()
    return {"api_token": token}


@router.get("/api-token")
async def get_api_token(current_user: User = Depends(get_current_user)):
    return {"has_token": bool(current_user.api_key)}
