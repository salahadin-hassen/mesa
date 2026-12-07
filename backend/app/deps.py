from typing import Annotated

from fastapi import Depends, Request, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.errors import AppError
from app.core.security import COOKIE_NAME, decode_access_token
from app.models import Role, User

DB = Annotated[Session, Depends(get_db)]

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
CSRF_HEADER = "x-mesa-client"


def get_current_user(request: Request, db: DB) -> User:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "not_authenticated", "Sign in to continue")
    payload = decode_access_token(token)
    if payload is None:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "session_expired", "Your session has expired")
    user = db.get(User, int(payload["sub"]))
    if user is None or not user.is_active or user.token_version != payload.get("ver"):
        raise AppError(status.HTTP_401_UNAUTHORIZED, "session_expired", "Your session has expired")
    # Cookie-authenticated writes must carry a custom header. Browsers cannot attach it
    # cross-site without a CORS preflight, which blocks CSRF even if SameSite is bypassed.
    if request.method not in SAFE_METHODS and request.headers.get(CSRF_HEADER) != "web":
        raise AppError(status.HTTP_403_FORBIDDEN, "csrf", "Missing client header")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: Role):
    def checker(user: CurrentUser) -> User:
        if user.role not in roles:
            raise AppError(status.HTTP_403_FORBIDDEN, "forbidden", "You do not have access to this")
        return user

    return checker


AdminUser = Annotated[User, Depends(require_roles(Role.admin))]
StaffUser = Annotated[User, Depends(require_roles(Role.admin, Role.kitchen))]
