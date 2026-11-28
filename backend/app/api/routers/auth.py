from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.logging import request_id_ctx
from app.core.security import (
    create_access_token,
    get_current_user,
    login_rate_limiter,
    verify_password,
)
from app.db.session import get_db
from app.models.entities import User
from app.schemas.contract import LoginData, LoginRequest, ResponseEnvelope, UserResponse

router = APIRouter(prefix="/auth", tags=["Auth"])


@router.post("/login", response_model=ResponseEnvelope[LoginData])
def login(
    payload: LoginRequest, request: Request, db: Session = Depends(get_db)
) -> ResponseEnvelope[LoginData]:
    client_ip = request.client.host if request.client else "unknown"
    rate_key = f"{client_ip}:{payload.email.lower()}"
    login_rate_limiter.check(rate_key)

    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        login_rate_limiter.record_failure(rate_key)
        raise AppError(
            "INVALID_CREDENTIALS",
            "Incorrect email or password",
            status.HTTP_401_UNAUTHORIZED,
        )

    if not user.is_active:
        raise AppError("ACCOUNT_DISABLED", "User account is disabled", status.HTTP_403_FORBIDDEN)

    login_rate_limiter.reset(rate_key)
    token = create_access_token(
        {
            "sub": user.id,
            "email": user.email,
            "role": user.role,
            "hospital_id": user.hospital_id,
        }
    )
    return ResponseEnvelope(
        data=LoginData(
            access_token=token,
            role=user.role,
            hospital_id=user.hospital_id,
            email=user.email,
        ),
        meta={"request_id": request_id_ctx.get("-")},
    )


@router.get("/me", response_model=ResponseEnvelope[UserResponse])
def get_me(
    current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)
) -> ResponseEnvelope[UserResponse]:
    user = db.query(User).filter(User.id == current_user.get("sub")).first()
    if not user:
        raise AppError("UNAUTHORIZED", "User not found", status.HTTP_401_UNAUTHORIZED)
    return ResponseEnvelope(
        data=UserResponse.model_validate(user),
        meta={"request_id": request_id_ctx.get("-")},
    )
