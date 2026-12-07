from fastapi import HTTPException, status


class AppError(HTTPException):
    """HTTP error with a stable machine-readable code alongside the human message."""

    def __init__(self, status_code: int, code: str, message: str, details: object = None):
        super().__init__(
            status_code=status_code, detail={"code": code, "message": message, "details": details}
        )


def not_found(what: str) -> AppError:
    return AppError(status.HTTP_404_NOT_FOUND, "not_found", f"{what} not found")


def conflict(code: str, message: str, details: object = None) -> AppError:
    return AppError(status.HTTP_409_CONFLICT, code, message, details)


def unprocessable(code: str, message: str, details: object = None) -> AppError:
    return AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, code, message, details)
