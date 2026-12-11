from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import EmailTemplate, LandingPage
from app.models.attachment import TemplateAttachment
from app.schemas.content import (
    AttachmentOut,
    ImportSiteRequest,
    LandingPageCreate,
    LandingPageDraft,
    LandingPageGenerateRequest,
    LandingPageOut,
    LandingPageUpdate,
    TemplateCreate,
    TemplateDraft,
    TemplateGenerateRequest,
    TemplateOut,
    TemplateUpdate,
)
from app.services.ai_template import LLMError, LLMNotConfigured, generate_template
from app.services.ai_landing import generate_landing_page
from app.services.auth import get_current_user

router = APIRouter(tags=["content"])

# --- Email Templates ---

tmpl = APIRouter(prefix="/templates")


@tmpl.get("/", response_model=list[TemplateOut])
async def list_templates(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    return (await db.execute(select(EmailTemplate).order_by(EmailTemplate.id))).scalars().all()


@tmpl.post("/", response_model=TemplateOut, status_code=201)
async def create_template(body: TemplateCreate, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    t = EmailTemplate(**body.model_dump())
    db.add(t)
    await db.commit()
    await db.refresh(t)
    return t


@tmpl.post("/generate-ai", response_model=TemplateDraft)
async def generate_ai_template(
    body: TemplateGenerateRequest,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    if not body.prompt.strip():
        raise HTTPException(400, "需求描述不能为空")
    try:
        draft = await generate_template(body.prompt, db)
    except LLMNotConfigured as e:
        raise HTTPException(503, str(e))
    except LLMError as e:
        raise HTTPException(502, str(e))
    return TemplateDraft(**draft)


@tmpl.get("/{tid}", response_model=TemplateOut)
async def get_template(tid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    t = await db.get(EmailTemplate, tid)
    if not t:
        raise HTTPException(404)
    return t


@tmpl.put("/{tid}", response_model=TemplateOut)
async def update_template(tid: int, body: TemplateUpdate, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    t = await db.get(EmailTemplate, tid)
    if not t:
        raise HTTPException(404)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(t, k, v)
    await db.commit()
    await db.refresh(t)
    return t


@tmpl.delete("/{tid}", status_code=204)
async def delete_template(tid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    t = await db.get(EmailTemplate, tid)
    if not t:
        raise HTTPException(404)
    await db.delete(t)
    await db.commit()


@tmpl.get("/{tid}/attachments", response_model=list[AttachmentOut])
async def list_attachments(tid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(
        select(TemplateAttachment).where(TemplateAttachment.template_id == tid)
    )).scalars().all()
    return rows


@tmpl.post("/{tid}/attachments", response_model=AttachmentOut, status_code=201)
async def upload_attachment(
    tid: int,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    t = await db.get(EmailTemplate, tid)
    if not t:
        raise HTTPException(404)
    data = await file.read()
    att = TemplateAttachment(
        template_id=tid,
        filename=file.filename,
        content_type=file.content_type or "application/octet-stream",
        size=len(data),
        data=data,
    )
    db.add(att)
    await db.commit()
    await db.refresh(att)
    return att


@tmpl.delete("/{tid}/attachments/{aid}", status_code=204)
async def delete_attachment(
    tid: int, aid: int,
    db: AsyncSession = Depends(get_db), _=Depends(get_current_user),
):
    att = await db.get(TemplateAttachment, aid)
    if not att or att.template_id != tid:
        raise HTTPException(404)
    await db.delete(att)
    await db.commit()


# --- Landing Pages ---

lp = APIRouter(prefix="/landing-pages")


@lp.post("/generate-ai", response_model=LandingPageDraft)
async def generate_ai_landing_page(
    body: LandingPageGenerateRequest,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    if not body.prompt.strip():
        raise HTTPException(400, "需求描述不能为空")
    try:
        draft = await generate_landing_page(body.prompt, db)
    except LLMNotConfigured as e:
        raise HTTPException(503, str(e))
    except LLMError as e:
        raise HTTPException(502, str(e))
    return LandingPageDraft(**draft)


@lp.get("/", response_model=list[LandingPageOut])
async def list_pages(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    return (await db.execute(select(LandingPage).order_by(LandingPage.id))).scalars().all()


@lp.post("/", response_model=LandingPageOut, status_code=201)
async def create_page(body: LandingPageCreate, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    p = LandingPage(**body.model_dump())
    db.add(p)
    await db.commit()
    await db.refresh(p)
    return p


@lp.post("/import-site", response_model=LandingPageOut, status_code=201)
async def import_site(
    body: ImportSiteRequest,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    from bs4 import BeautifulSoup
    from urllib.parse import urljoin, urlparse

    import httpx
    async with httpx.AsyncClient(
        timeout=15,
        follow_redirects=True,
        headers={"User-Agent": "Mozilla/5.0 (compatible; PhishGuard/1.0)"},
    ) as client:
        resp = await client.get(body.url)
        resp.raise_for_status()
    base = str(resp.url)
    raw_html = resp.text

    soup = BeautifulSoup(raw_html, "html.parser")

    # Remove <noscript> — JS-disabled warning, unnecessary in static import
    for ns in soup.find_all("noscript"):
        ns.decompose()

    # Make relative URLs absolute so assets load from the original host
    for tag, attr in [
        ("img", "src"), ("link", "href"), ("script", "src"),
        ("a", "href"), ("iframe", "src"),
        ("video", "src"), ("audio", "src"), ("source", "src"),
        ("input", "src"),
    ]:
        for el in soup.find_all(tag, **{attr: True}):
            val = el[attr].strip()
            if not val or val.startswith(("javascript:", "data:", "#", "mailto:")):
                continue
            el[attr] = urljoin(base, val)

    # Clear form actions → POST to phish server (current URL = /{cid}/{rid})
    for form in soup.find_all("form"):
        form["action"] = ""
        if form.get("method", "get").lower() != "post":
            form["method"] = "post"

    title_tag = soup.find("title")
    page_title = title_tag.get_text(strip=True)[:80] if title_tag else ""
    host = urlparse(base).netloc
    name = f"{page_title} ({host})" if page_title else f"导入: {host}"

    p = LandingPage(name=name, html=str(soup))
    db.add(p)
    await db.commit()
    await db.refresh(p)
    return p


@lp.get("/{pid}", response_model=LandingPageOut)
async def get_page(pid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    p = await db.get(LandingPage, pid)
    if not p:
        raise HTTPException(404)
    return p


@lp.put("/{pid}", response_model=LandingPageOut)
async def update_page(pid: int, body: LandingPageUpdate, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    p = await db.get(LandingPage, pid)
    if not p:
        raise HTTPException(404)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(p, k, v)
    await db.commit()
    await db.refresh(p)
    return p


@lp.delete("/{pid}", status_code=204)
async def delete_page(pid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    p = await db.get(LandingPage, pid)
    if not p:
        raise HTTPException(404)
    await db.delete(p)
    await db.commit()


router.include_router(tmpl)
router.include_router(lp)
