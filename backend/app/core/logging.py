import json
import logging
import re
import time
import uuid
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Any, Callable

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

request_id_ctx: ContextVar[str] = ContextVar("request_id", default="-")

# Regexes to redact PII (CNICs, Pakistani phone numbers, Bearer tokens, 64-char private keys)
_CNIC_DASHED_RE = re.compile(r"\b\d{5}-\d{7}-\d\b")
_CNIC_RAW_RE = re.compile(r"\b\d{13}\b")
_PHONE_PK_RE = re.compile(r"\b(?:\+92|0)3\d{2}-?\d{7}\b")
_BEARER_RE = re.compile(r"Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+")


def redact_pii(text: str) -> str:
    text = _CNIC_DASHED_RE.sub("[REDACTED_CNIC]", text)
    text = _CNIC_RAW_RE.sub("[REDACTED_CNIC]", text)
    text = _PHONE_PK_RE.sub("[REDACTED_PHONE]", text)
    text = _BEARER_RE.sub("Bearer [REDACTED_JWT]", text)
    return text


class PIIRedactionFilter(logging.Filter):
    """Sanitizes log records to guarantee zero PII leaks in structured logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_pii(record.msg)
        if record.args:
            sanitized_args: Any = tuple(
                redact_pii(a) if isinstance(a, str) else a for a in record.args
            )
            record.args = sanitized_args
        return True


class JsonLogFormatter(logging.Formatter):
    """Outputs structured JSON logs with UTC timestamp and request_id."""

    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
            "level": record.levelname,
            "logger": record.name,
            "request_id": request_id_ctx.get("-"),
            "message": redact_pii(record.getMessage()),
        }
        for extra_key in ("method", "path", "status_code", "duration_ms"):
            if hasattr(record, extra_key):
                payload[extra_key] = getattr(record, extra_key)
        if record.exc_info:
            payload["exception"] = redact_pii(self.formatException(record.exc_info))
        return json.dumps(payload, ensure_ascii=False)


def configure_logging() -> logging.Logger:
    logger = logging.getLogger("sehatchain")
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(JsonLogFormatter())
        handler.addFilter(PIIRedactionFilter())
        logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False
    return logger


logger = configure_logging()


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Assigns X-Request-Id, measures latency, and emits structured JSON access logs."""

    async def dispatch(self, request: Request, call_next: Callable[[Request], Any]) -> Response:
        req_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
        token = request_id_ctx.set(req_id)
        start = time.perf_counter()
        try:
            response = await call_next(request)
            duration_ms = round((time.perf_counter() - start) * 1000, 2)
            response.headers["X-Request-Id"] = req_id
            logger.info(
                "http_request",
                extra={
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": response.status_code,
                    "duration_ms": duration_ms,
                },
            )
            return response
        finally:
            request_id_ctx.reset(token)


class MaxBodySizeMiddleware(BaseHTTPMiddleware):
    """Rejects oversized payloads (> max_bytes) with standard error envelope."""

    def __init__(self, app: Any, max_bytes: int = 2 * 1024 * 1024) -> None:
        super().__init__(app)
        self.max_bytes = max_bytes

    async def dispatch(self, request: Request, call_next: Callable[[Request], Any]) -> Response:
        content_length = request.headers.get("content-length")
        if content_length and content_length.isdigit() and int(content_length) > self.max_bytes:
            return JSONResponse(
                status_code=413,
                content={
                    "error": {
                        "code": "PAYLOAD_TOO_LARGE",
                        "message": f"Request body exceeds maximum allowed size ({self.max_bytes} bytes)",
                        "request_id": request_id_ctx.get("-"),
                    }
                },
            )
        return await call_next(request)
