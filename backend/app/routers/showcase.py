"""Studio showcase API: demo videos, photography packages, and contact details."""

import json
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import StreamingResponse
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.security import get_current_user
from app.core.validators import read_upload_with_limit, sanitize_filename
from app.database import get_db
from app.models import StudioPackage, StudioProfile, StudioVideo, User
from app.routers.guest import _resolve_valid_event_token
from app.schemas import (
    StudioPackageCreateRequest,
    StudioPackageResponse,
    StudioPackageUpdateRequest,
    StudioProfileRequest,
    StudioProfileResponse,
    StudioShowcaseResponse,
    StudioVideoCreateRequest,
    StudioVideoResponse,
    StudioVideoUpdateRequest,
)
from app.services.storage_service import storage_service
from app.services.video_service import enqueue_video_optimization

router = APIRouter(tags=["Studio Showcase"])
settings = get_settings()

MAX_VIDEO_UPLOAD_BYTES = 500 * 1024 * 1024  # 500 MB
VIDEO_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024  # 4 MB chunks
STREAM_RANGE_MAX_BYTES = 4 * 1024 * 1024  # Cap open-ended Range chunks to 4 MB for fast start
STREAM_READ_CHUNK_BYTES = 1024 * 1024  # 1 MB disk read buffer
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".m4v"}
EXT_TO_MIME = {
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
}


def _clean_opt(val: Optional[str]) -> Optional[str]:
    if val is None:
        return None
    stripped = val.strip()
    return stripped or None


def _validate_safe_url(url: Optional[str], field_label: str) -> Optional[str]:
    cleaned = _clean_opt(url)
    if not cleaned:
        return None
    if not (cleaned.startswith("https://") or cleaned.startswith("http://")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field_label} must start with https:// or http://",
        )
    return cleaned


def _serialize_profile(profile: Optional[StudioProfile], studio_name: str) -> StudioProfileResponse:
    if not profile:
        return StudioProfileResponse(studio_name=studio_name)
    logo_url = None
    if profile.logo_storage_key:
        if profile.logo_provider == "cloudinary":
            logo_url = profile.logo_storage_key
        else:
            base = settings.BACKEND_URL.rstrip("/")
            ver = int(profile.updated_at.timestamp()) if profile.updated_at else 1
            logo_url = f"{base}/api/showcase/logo/{profile.owner_id}?v={ver}"
    return StudioProfileResponse(
        studio_name=studio_name,
        logo_url=logo_url,
        tagline=profile.tagline,
        phone=profile.phone,
        whatsapp=profile.whatsapp,
        email=profile.email,
        instagram_url=profile.instagram_url,
        youtube_url=profile.youtube_url,
        website_url=profile.website_url,
        address=profile.address,
        updated_at=profile.updated_at,
    )


def _serialize_video(video: StudioVideo, event_token: Optional[str] = None) -> StudioVideoResponse:
    base = settings.BACKEND_URL.rstrip("/")
    if video.source_type == "upload":
        suffix = f"?token={event_token}" if event_token else ""
        playback_url = f"{base}/api/showcase/videos/{video.id}/stream{suffix}"
    else:
        playback_url = video.video_url or ""
    poster_url = None
    if video.poster_storage_key:
        ver = video.file_size_bytes or 1
        params = [f"v={ver}"]
        if event_token:
            params.append(f"token={event_token}")
        poster_url = f"{base}/api/showcase/videos/{video.id}/poster?{'&'.join(params)}"
    return StudioVideoResponse(
        id=video.id,
        title=video.title,
        category=video.category,
        description=video.description,
        source_type=video.source_type,
        video_url=video.video_url,
        playback_url=playback_url,
        poster_url=poster_url,
        width=video.width,
        height=video.height,
        mime_type=video.mime_type,
        file_size_bytes=video.file_size_bytes or 0,
        is_active=video.is_active,
        sort_order=video.sort_order or 0,
        created_at=video.created_at,
    )


def _serialize_package(pkg: StudioPackage) -> StudioPackageResponse:
    try:
        features = json.loads(pkg.features_json or "[]")
        if not isinstance(features, list):
            features = []
    except Exception:
        features = []
    return StudioPackageResponse(
        id=pkg.id,
        name=pkg.name,
        price_label=pkg.price_label,
        subtitle=pkg.subtitle,
        features=[str(f) for f in features if str(f).strip()],
        is_featured=pkg.is_featured,
        is_active=pkg.is_active,
        sort_order=pkg.sort_order or 0,
        created_at=pkg.created_at,
    )


def _build_showcase_payload(
    db: Session,
    owner: User,
    *,
    active_only: bool = False,
    event_token: Optional[str] = None,
) -> StudioShowcaseResponse:
    studio_name = owner.studio_name or settings.STUDIO_NAME
    profile = db.query(StudioProfile).filter(StudioProfile.owner_id == owner.id).first()

    video_query = db.query(StudioVideo).filter(StudioVideo.owner_id == owner.id)
    pkg_query = db.query(StudioPackage).filter(StudioPackage.owner_id == owner.id)
    if active_only:
        video_query = video_query.filter(StudioVideo.is_active.is_(True))
        pkg_query = pkg_query.filter(StudioPackage.is_active.is_(True))

    videos = video_query.order_by(StudioVideo.sort_order.asc(), StudioVideo.created_at.desc()).all()
    packages = pkg_query.order_by(StudioPackage.sort_order.asc(), StudioPackage.created_at.asc()).all()

    return StudioShowcaseResponse(
        studio_name=studio_name,
        profile=_serialize_profile(profile, studio_name),
        videos=[_serialize_video(v, event_token=event_token) for v in videos],
        packages=[_serialize_package(p) for p in packages],
    )


# ---------- Public Guest Endpoint ----------

@router.get("/api/guest/{event_token}/showcase", response_model=StudioShowcaseResponse)
def get_guest_showcase(event_token: str, db: Session = Depends(get_db)):
    _token_row, event = _resolve_valid_event_token(db, event_token)
    owner = event.owner
    if not owner:
        return StudioShowcaseResponse(
            studio_name=settings.STUDIO_NAME,
            profile=StudioProfileResponse(studio_name=settings.STUDIO_NAME),
            videos=[],
            packages=[],
        )
    return _build_showcase_payload(db, owner, active_only=True, event_token=event_token)


# ---------- Video Streaming (with HTTP Range support) ----------

def _authorize_video_read(
    db: Session,
    video: StudioVideo,
    event_token: Optional[str],
    auth_token: Optional[str],
) -> None:
    if event_token:
        _tok, event = _resolve_valid_event_token(db, event_token)
        if event.owner_id == video.owner_id and video.is_active:
            return
    if auth_token:
        try:
            payload = jwt.decode(auth_token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
            user_id = payload.get("sub")
            if user_id:
                user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
                if user and (user.role == "admin" or user.id == video.owner_id):
                    return
        except JWTError:
            pass
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Unauthorized access to this studio video.",
    )


@router.get("/api/showcase/videos/{video_id}/poster")
def get_studio_video_poster(
    video_id: str,
    token: Optional[str] = Query(default=None),
    auth: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    video = db.query(StudioVideo).filter(StudioVideo.id == video_id).first()
    if not video or not video.poster_storage_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Poster not found.")
    _authorize_video_read(db, video, event_token=token, auth_token=auth)
    try:
        data = storage_service.read_bytes(video.poster_storage_key, video.storage_provider or "local")
    except FileNotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Poster file not found.")
    return Response(
        content=data,
        media_type="image/jpeg",
        headers={
            "Cache-Control": "public, max-age=86400",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/api/showcase/videos/{video_id}/stream")
def stream_studio_video(
    video_id: str,
    request: Request,
    token: Optional[str] = Query(default=None),
    auth: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    video = db.query(StudioVideo).filter(StudioVideo.id == video_id).first()
    if not video or video.source_type != "upload" or not video.storage_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found.")

    _authorize_video_read(db, video, event_token=token, auth_token=auth)

    media_type = video.mime_type or "video/mp4"
    local_path = storage_service.get_local_file_path(video.storage_key, video.storage_provider)
    if local_path is None:
        data = storage_service.read_bytes(video.storage_key, video.storage_provider)
        return Response(content=data, media_type=media_type, headers={"Accept-Ranges": "bytes"})

    file_size = local_path.stat().st_size
    range_header = request.headers.get("range")
    start = 0
    end = file_size - 1
    status_code = status.HTTP_200_OK

    if range_header and range_header.startswith("bytes="):
        byte_range = range_header.replace("bytes=", "", 1).split(",", 1)[0].strip()
        start_str, _, end_str = byte_range.partition("-")
        try:
            if start_str:
                start = int(start_str)
            if end_str:
                end = int(end_str)
            elif start_str:
                # Cap open-ended Range responses so browsers get fast first-frame playback over tunnels/4G
                end = min(start + STREAM_RANGE_MAX_BYTES - 1, file_size - 1)
            else:
                end = min(STREAM_RANGE_MAX_BYTES - 1, file_size - 1)
            if start >= file_size or end < start:
                return Response(
                    status_code=status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE,
                    headers={"Content-Range": f"bytes */{file_size}"},
                )
            end = min(end, file_size - 1)
            status_code = status.HTTP_206_PARTIAL_CONTENT
        except ValueError:
            start, end = 0, min(STREAM_RANGE_MAX_BYTES - 1, file_size - 1)
            status_code = status.HTTP_206_PARTIAL_CONTENT

    chunk_length = end - start + 1

    def iter_file():
        with open(local_path, "rb") as f:
            f.seek(start)
            remaining = chunk_length
            while remaining > 0:
                chunk = f.read(min(STREAM_READ_CHUNK_BYTES, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(chunk_length),
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
    }
    if status_code == status.HTTP_206_PARTIAL_CONTENT:
        headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"

    return StreamingResponse(iter_file(), status_code=status_code, media_type=media_type, headers=headers)


# ---------- Admin / Studio Management Endpoints ----------

@router.get("/api/showcase", response_model=StudioShowcaseResponse)
def get_my_showcase(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return _build_showcase_payload(db, current_user, active_only=False)


@router.put("/api/showcase/profile", response_model=StudioProfileResponse)
def upsert_studio_profile(
    payload: StudioProfileRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = db.query(StudioProfile).filter(StudioProfile.owner_id == current_user.id).first()
    if not profile:
        profile = StudioProfile(owner_id=current_user.id)
        db.add(profile)

    profile.tagline = _clean_opt(payload.tagline)
    profile.phone = _clean_opt(payload.phone)
    profile.whatsapp = _clean_opt(payload.whatsapp)
    profile.email = _clean_opt(payload.email)
    profile.instagram_url = _validate_safe_url(payload.instagram_url, "Instagram URL")
    profile.youtube_url = _validate_safe_url(payload.youtube_url, "YouTube URL")
    profile.website_url = _validate_safe_url(payload.website_url, "Website URL")
    profile.address = _clean_opt(payload.address)

    db.commit()
    db.refresh(profile)
    return _serialize_profile(profile, current_user.studio_name or settings.STUDIO_NAME)


@router.get("/api/showcase/logo/{owner_id}")
def get_studio_logo(owner_id: str, db: Session = Depends(get_db)):
    profile = db.query(StudioProfile).filter(StudioProfile.owner_id == owner_id).first()
    if not profile or not profile.logo_storage_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Studio logo not found.")
    media_type = profile.logo_mime_type or "image/png"
    try:
        data = storage_service.read_bytes(profile.logo_storage_key, profile.logo_provider)
    except FileNotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Studio logo file not found.")
    return Response(
        content=data,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=300"},
    )


@router.post("/api/showcase/logo", response_model=StudioProfileResponse)
async def upload_studio_logo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    safe_name = sanitize_filename(file.filename or "logo.png")
    ext = Path(safe_name).suffix.lower()
    allowed_logo_mimes = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
    }
    if ext not in allowed_logo_mimes:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported logo format. Allowed: PNG, JPG, JPEG, WEBP.",
        )

    raw_bytes = await read_upload_with_limit(
        file, max_bytes=5 * 1024 * 1024, filename=safe_name
    )
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty logo file.")

    profile = db.query(StudioProfile).filter(StudioProfile.owner_id == current_user.id).first()
    if not profile:
        profile = StudioProfile(owner_id=current_user.id)
        db.add(profile)

    if profile.logo_storage_key:
        storage_service.delete(profile.logo_storage_key, profile.logo_provider)

    mime_type = allowed_logo_mimes[ext]
    storage_key = f"showcase/logos/{current_user.id}/{uuid.uuid4()}{ext}"
    saved_key, provider = storage_service.save_bytes(storage_key, raw_bytes, mime_type)

    profile.logo_storage_key = saved_key
    profile.logo_provider = provider
    profile.logo_mime_type = mime_type
    db.commit()
    db.refresh(profile)
    return _serialize_profile(profile, current_user.studio_name or settings.STUDIO_NAME)


@router.delete("/api/showcase/logo", response_model=StudioProfileResponse)
def delete_studio_logo(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = db.query(StudioProfile).filter(StudioProfile.owner_id == current_user.id).first()
    if profile and profile.logo_storage_key:
        storage_service.delete(profile.logo_storage_key, profile.logo_provider)
        profile.logo_storage_key = None
        profile.logo_provider = None
        profile.logo_mime_type = None
        db.commit()
        db.refresh(profile)
    return _serialize_profile(profile, current_user.studio_name or settings.STUDIO_NAME)


@router.post("/api/showcase/videos", response_model=StudioVideoResponse, status_code=status.HTTP_201_CREATED)
def add_video_link(
    payload: StudioVideoCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    safe_url = _validate_safe_url(payload.video_url, "Video URL")
    video = StudioVideo(
        owner_id=current_user.id,
        title=payload.title.strip(),
        category=_clean_opt(payload.category),
        description=_clean_opt(payload.description),
        source_type="url",
        video_url=safe_url,
        is_active=payload.is_active,
        sort_order=payload.sort_order,
    )
    db.add(video)
    db.commit()
    db.refresh(video)
    if provider == "local":
        enqueue_video_optimization(video.id)
    return _serialize_video(video)


@router.post("/api/showcase/videos/upload", response_model=StudioVideoResponse, status_code=status.HTTP_201_CREATED)
async def upload_demo_video(
    file: UploadFile = File(...),
    title: str = Form(...),
    category: Optional[str] = Form(default=None),
    description: Optional[str] = Form(default=None),
    is_active: bool = Form(default=True),
    sort_order: int = Form(default=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    safe_name = sanitize_filename(file.filename or "demo.mp4")
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported video format. Allowed: MP4, WEBM, MOV, M4V.",
        )

    mime_type = EXT_TO_MIME.get(ext, "video/mp4")
    video_id = str(uuid.uuid4())
    storage_key = f"showcase/videos/{current_user.id}/{video_id}{ext}"

    if storage_service.provider == "local":
        # Stream straight to disk in 4 MB chunks so 500 MB uploads don't spike RAM
        target_path = storage_service._local_path(storage_key)
        target_path.parent.mkdir(parents=True, exist_ok=True)
        total_bytes = 0
        try:
            with open(target_path, "wb") as out_file:
                while True:
                    chunk = await file.read(VIDEO_UPLOAD_CHUNK_BYTES)
                    if not chunk:
                        break
                    total_bytes += len(chunk)
                    if total_bytes > MAX_VIDEO_UPLOAD_BYTES:
                        raise HTTPException(
                            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                            detail=f"File '{safe_name}' exceeds maximum allowed size of 500 MB.",
                        )
                    out_file.write(chunk)
        except Exception:
            if target_path.exists():
                target_path.unlink(missing_ok=True)
            raise
        if total_bytes == 0:
            if target_path.exists():
                target_path.unlink(missing_ok=True)
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty video file.")
        saved_key, provider = storage_key, "local"
    else:
        raw_bytes = await read_upload_with_limit(
            file, max_bytes=MAX_VIDEO_UPLOAD_BYTES, filename=safe_name
        )
        if not raw_bytes:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty video file.")
        total_bytes = len(raw_bytes)
        saved_key, provider = storage_service.save_bytes(storage_key, raw_bytes, mime_type)

    video = StudioVideo(
        id=video_id,
        owner_id=current_user.id,
        title=title.strip() or Path(safe_name).stem,
        category=_clean_opt(category),
        description=_clean_opt(description),
        source_type="upload",
        storage_key=saved_key,
        storage_provider=provider,
        mime_type=mime_type,
        file_size_bytes=total_bytes,
        is_active=is_active,
        sort_order=sort_order,
    )
    db.add(video)
    db.commit()
    db.refresh(video)
    if provider == "local":
        enqueue_video_optimization(video.id)
    return _serialize_video(video)


@router.patch("/api/showcase/videos/{video_id}", response_model=StudioVideoResponse)
def update_video(
    video_id: str,
    payload: StudioVideoUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    video = db.query(StudioVideo).filter(
        StudioVideo.id == video_id, StudioVideo.owner_id == current_user.id
    ).first()
    if not video:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found.")

    data = payload.model_dump(exclude_unset=True)
    if "title" in data and data["title"] is not None:
        video.title = data["title"].strip()
    if "category" in data:
        video.category = _clean_opt(data["category"])
    if "description" in data:
        video.description = _clean_opt(data["description"])
    if "video_url" in data and video.source_type == "url":
        video.video_url = _validate_safe_url(data["video_url"], "Video URL")
    if "is_active" in data and data["is_active"] is not None:
        video.is_active = data["is_active"]
    if "sort_order" in data and data["sort_order"] is not None:
        video.sort_order = data["sort_order"]

    db.commit()
    db.refresh(video)
    return _serialize_video(video)


@router.delete("/api/showcase/videos/{video_id}")
def delete_video(
    video_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    video = db.query(StudioVideo).filter(
        StudioVideo.id == video_id, StudioVideo.owner_id == current_user.id
    ).first()
    if not video:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found.")

    if video.source_type == "upload" and video.storage_key:
        storage_service.delete(video.storage_key, video.storage_provider)
    if video.poster_storage_key:
        storage_service.delete(video.poster_storage_key, video.storage_provider or "local")
    db.delete(video)
    db.commit()
    return {"deleted": True, "video_id": video_id}


@router.post("/api/showcase/packages", response_model=StudioPackageResponse, status_code=status.HTTP_201_CREATED)
def create_package(
    payload: StudioPackageCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    clean_features = [f.strip() for f in payload.features if f and f.strip()]
    pkg = StudioPackage(
        owner_id=current_user.id,
        name=payload.name.strip(),
        price_label=payload.price_label.strip(),
        subtitle=_clean_opt(payload.subtitle),
        features_json=json.dumps(clean_features),
        is_featured=payload.is_featured,
        is_active=payload.is_active,
        sort_order=payload.sort_order,
    )
    db.add(pkg)
    db.commit()
    db.refresh(pkg)
    return _serialize_package(pkg)


@router.patch("/api/showcase/packages/{package_id}", response_model=StudioPackageResponse)
def update_package(
    package_id: str,
    payload: StudioPackageUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pkg = db.query(StudioPackage).filter(
        StudioPackage.id == package_id, StudioPackage.owner_id == current_user.id
    ).first()
    if not pkg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Package not found.")

    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        pkg.name = data["name"].strip()
    if "price_label" in data and data["price_label"] is not None:
        pkg.price_label = data["price_label"].strip()
    if "subtitle" in data:
        pkg.subtitle = _clean_opt(data["subtitle"])
    if "features" in data and data["features"] is not None:
        pkg.features_json = json.dumps([f.strip() for f in data["features"] if f and f.strip()])
    if "is_featured" in data and data["is_featured"] is not None:
        pkg.is_featured = data["is_featured"]
    if "is_active" in data and data["is_active"] is not None:
        pkg.is_active = data["is_active"]
    if "sort_order" in data and data["sort_order"] is not None:
        pkg.sort_order = data["sort_order"]

    db.commit()
    db.refresh(pkg)
    return _serialize_package(pkg)


@router.delete("/api/showcase/packages/{package_id}")
def delete_package(
    package_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pkg = db.query(StudioPackage).filter(
        StudioPackage.id == package_id, StudioPackage.owner_id == current_user.id
    ).first()
    if not pkg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Package not found.")

    db.delete(pkg)
    db.commit()
    return {"deleted": True, "package_id": package_id}
