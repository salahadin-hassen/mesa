import io
import secrets

from fastapi import UploadFile
from PIL import Image, UnidentifiedImageError

from app.core.config import get_settings
from app.core.errors import unprocessable

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_EDGE = 1600


def save_menu_image(upload: UploadFile) -> str:
    """Validate an uploaded image by decoding it, then re-encode to WebP (drops metadata)."""
    settings = get_settings()
    raw = upload.file.read(settings.max_upload_bytes + 1)
    if len(raw) > settings.max_upload_bytes:
        raise unprocessable("image_too_large", "Images must be 5 MB or smaller")
    try:
        img = Image.open(io.BytesIO(raw))
        fmt = img.format
        img.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise unprocessable("invalid_image", "Upload a JPEG, PNG or WebP image") from exc
    if fmt not in ALLOWED_FORMATS:
        raise unprocessable("invalid_image", "Upload a JPEG, PNG or WebP image")
    rgb = img.convert("RGB")
    rgb.thumbnail((MAX_EDGE, MAX_EDGE))
    rel = f"menu/upload-{secrets.token_hex(8)}.webp"
    dest = settings.media_dir / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    rgb.save(dest, "WEBP", quality=82, method=5)
    return rel


def delete_media(rel: str | None) -> None:
    if rel and rel.startswith("menu/upload-"):
        path = get_settings().media_dir / rel
        path.unlink(missing_ok=True)
