from typing import Any, Dict

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.logging import request_id_ctx
from app.core.security import require_roles
from app.db.seed import seed_database
from app.db.session import engine, get_db
from app.models.entities import Base, Claim
from app.schemas.contract import ResponseEnvelope

router = APIRouter(prefix="/admin", tags=["Admin"])
demo_router = APIRouter(prefix="/demo", tags=["Demo"])


@router.post("/demo/reset", response_model=ResponseEnvelope[Dict[str, Any]])
def reset_demo_database(
    _user: dict = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
) -> ResponseEnvelope[Dict[str, Any]]:
    if not settings.DEMO_MODE:
        raise AppError(
            "FORBIDDEN",
            "Demo reset is only permitted when DEMO_MODE=true",
            status.HTTP_403_FORBIDDEN,
        )
    db.close()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    fresh_db = Session(bind=engine)
    try:
        seed_database(fresh_db)
    finally:
        fresh_db.close()

    return ResponseEnvelope(
        data={"reset": True, "message": "Database reset and reseeded (blockchain untouched)"},
        meta={"request_id": request_id_ctx.get("-")},
    )


@demo_router.post("/tamper-claim/{claim_id}", response_model=ResponseEnvelope[Dict[str, Any]])
def tamper_claim_for_demo(
    claim_id: str,
    new_amount_pkr: int,
    db: Session = Depends(get_db),
) -> ResponseEnvelope[Dict[str, Any]]:
    if not settings.DEMO_MODE:
        raise AppError(
            "FORBIDDEN",
            "Demo tamper simulation is only permitted when DEMO_MODE=true",
            status.HTTP_403_FORBIDDEN,
        )
    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", "Claim not found", status.HTTP_404_NOT_FOUND)
    claim.claim_amount_pkr = int(new_amount_pkr)
    db.commit()
    return ResponseEnvelope(
        data={"claim_id": claim.claim_id, "claim_amount_pkr": claim.claim_amount_pkr},
        meta={"request_id": request_id_ctx.get("-")},
    )
