from typing import Any, Dict, Optional

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.logging import logger, request_id_ctx

ERROR_CATALOGUE: Dict[str, int] = {
    "UNAUTHORIZED": status.HTTP_401_UNAUTHORIZED,
    "INVALID_CREDENTIALS": status.HTTP_401_UNAUTHORIZED,
    "FORBIDDEN": status.HTTP_403_FORBIDDEN,
    "ACCOUNT_DISABLED": status.HTTP_403_FORBIDDEN,
    "HOSPITAL_NOT_REGISTERED": status.HTTP_403_FORBIDDEN,
    "CLAIM_NOT_FOUND": status.HTTP_404_NOT_FOUND,
    "HOSPITAL_NOT_FOUND": status.HTTP_404_NOT_FOUND,
    "PACKAGE_NOT_FOUND": status.HTTP_404_NOT_FOUND,
    "ANALYSIS_NOT_FOUND": status.HTTP_404_NOT_FOUND,
    "NO_HOSPITAL_ATTACHED": status.HTTP_400_BAD_REQUEST,
    "HOSPITAL_ALREADY_EXISTS": status.HTTP_400_BAD_REQUEST,
    "AMOUNT_ABOVE_RATE": status.HTTP_400_BAD_REQUEST,
    "INVALID_DIAGNOSIS": status.HTTP_400_BAD_REQUEST,
    "INVALID_DATES": status.HTTP_400_BAD_REQUEST,
    "INVALID_DECISION": status.HTTP_400_BAD_REQUEST,
    "INVALID_TRANSITION": status.HTTP_400_BAD_REQUEST,
    "RESPONSE_ALREADY_RECORDED": status.HTTP_400_BAD_REQUEST,
    "INVALID_TOKEN": status.HTTP_401_UNAUTHORIZED,
    "TOKEN_EXPIRED": status.HTTP_401_UNAUTHORIZED,
    "CLAIM_EXISTS": status.HTTP_409_CONFLICT,
    "IDEMPOTENCY_CONFLICT": status.HTTP_409_CONFLICT,
    "VALIDATION_ERROR": 422,
    "RATE_LIMITED": status.HTTP_429_TOO_MANY_REQUESTS,
    "CHAIN_UNAVAILABLE": status.HTTP_503_SERVICE_UNAVAILABLE,
    "CHAIN_REVERTED": status.HTTP_400_BAD_REQUEST,
    "INTERNAL_ERROR": status.HTTP_500_INTERNAL_SERVER_ERROR,
}


class AppError(Exception):
    def __init__(
        self,
        code: str,
        message: str,
        status_code: Optional[int] = None,
        details: Optional[Dict[str, Any]] = None,
    ) -> None:
        self.code = code
        self.message = message
        self.status_code = status_code or ERROR_CATALOGUE.get(code, status.HTTP_400_BAD_REQUEST)
        self.details = details
        super().__init__(message)


def _error_envelope(
    code: str,
    message: str,
    details: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    err: Dict[str, Any] = {
        "code": code,
        "message": message,
        "request_id": request_id_ctx.get("-"),
    }
    if details is not None:
        err["details"] = details
    return {"error": err}


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error_handler(_request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_envelope(exc.code, exc.message, exc.details),
        )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
        if isinstance(exc.detail, dict) and "error" in exc.detail:
            err = dict(exc.detail["error"])
            err.setdefault("request_id", request_id_ctx.get("-"))
            return JSONResponse(status_code=exc.status_code, content={"error": err})
        code = (
            "UNAUTHORIZED"
            if exc.status_code == 401
            else "FORBIDDEN" if exc.status_code == 403 else "HTTP_ERROR"
        )
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_envelope(code, str(exc.detail)),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content=_error_envelope(
                "VALIDATION_ERROR",
                "Request validation failed",
                {"errors": exc.errors()},
            ),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled_exception: %s", type(exc).__name__)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=_error_envelope("INTERNAL_ERROR", "An unexpected internal error occurred"),
        )
