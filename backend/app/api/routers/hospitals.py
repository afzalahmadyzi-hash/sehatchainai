import uuid
from typing import List

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.blockchain.client import chain_client
from app.core.errors import AppError
from app.core.logging import request_id_ctx
from app.core.security import require_roles
from app.db.session import get_db
from app.models.entities import Hospital
from app.schemas.contract import HospitalCreate, HospitalResponse, ResponseEnvelope

router = APIRouter(prefix="/hospitals", tags=["Hospitals"])


@router.get("", response_model=ResponseEnvelope[List[HospitalResponse]])
def list_hospitals(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    _user: dict = Depends(require_roles("ADMIN", "AUDITOR")),
    db: Session = Depends(get_db),
) -> ResponseEnvelope[List[HospitalResponse]]:
    query = db.query(Hospital)
    total = query.count()
    items = query.order_by(Hospital.created_at.desc()).offset((page - 1) * size).limit(size).all()
    pages = (total + size - 1) // size if total > 0 else 1
    return ResponseEnvelope(
        data=[HospitalResponse.model_validate(h) for h in items],
        meta={
            "page": page,
            "size": size,
            "total": total,
            "pages": pages,
            "request_id": request_id_ctx.get("-"),
        },
    )


@router.post(
    "", response_model=ResponseEnvelope[HospitalResponse], status_code=status.HTTP_201_CREATED
)
def create_hospital(
    payload: HospitalCreate,
    _user: dict = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
) -> ResponseEnvelope[HospitalResponse]:
    norm_wallet = payload.wallet_address.lower()
    existing = db.query(Hospital).filter(Hospital.wallet_address == norm_wallet).first()
    if existing:
        raise AppError(
            "HOSPITAL_ALREADY_EXISTS",
            f"Hospital with wallet {norm_wallet} already exists",
            status.HTTP_400_BAD_REQUEST,
        )

    hosp = Hospital(
        id=str(uuid.uuid4()),
        name=payload.name,
        district=payload.district or "Peshawar",
        wallet_address=norm_wallet,
        registration_status="ACTIVE",
    )
    db.add(hosp)
    db.commit()
    db.refresh(hosp)

    # Best-effort on-chain hospital registration
    chain_client.register_hospital(hosp.wallet_address, hosp.id, db=db)

    return ResponseEnvelope(
        data=HospitalResponse.model_validate(hosp),
        meta={"request_id": request_id_ctx.get("-")},
    )
