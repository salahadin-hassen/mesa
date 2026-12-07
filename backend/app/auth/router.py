from fastapi import APIRouter, Request, Response, status
from sqlalchemy import func, select

from app.auth.ratelimit import login_limiter
from app.auth.schemas import LoginIn, UserOut
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import (
    COOKIE_NAME,
    DUMMY_HASH,
    create_access_token,
    verify_password,
)
from app.deps import DB, CurrentUser
from app.models import User

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=settings.access_token_minutes * 60,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


@router.post("/login", response_model=UserOut)
def login(payload: LoginIn, request: Request, response: Response, db: DB) -> User:
    client = request.client.host if request.client else "unknown"
    key = f"{client}:{payload.email.lower()}"
    if not login_limiter.hit(key):
        raise AppError(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "rate_limited",
            "Too many sign-in attempts. Try again in a few minutes.",
        )
    user = db.scalar(select(User).where(func.lower(User.email) == payload.email.lower()))
    valid = verify_password(payload.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not valid or not user.is_active:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "invalid_credentials", "Email or password is incorrect")
    login_limiter.reset(key)
    _set_session_cookie(response, create_access_token(user.id, user.token_version))
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response) -> Response:
    response.delete_cookie(COOKIE_NAME, path="/")
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user


@router.get("/demo-accounts")
def demo_accounts() -> list[dict[str, str]]:
    """Demo credentials for the public portfolio deployment. Empty unless MESA_SHOW_DEMO_LOGINS=true."""
    if not get_settings().show_demo_logins:
        return []
    from app.seed import DEMO_ADMIN, DEMO_KITCHEN

    return [
        {"role": "admin", "label": "Manager", "email": DEMO_ADMIN[0], "password": DEMO_ADMIN[2]},
        {"role": "kitchen", "label": "Kitchen", "email": DEMO_KITCHEN[0], "password": DEMO_KITCHEN[2]},
    ]
