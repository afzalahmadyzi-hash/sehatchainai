from typing import Any, Dict

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.logging import request_id_ctx
from app.core.security import require_roles
from app.db.session import get_db
from app.schemas.contract import ResponseEnvelope
from app.services.dashboard_service import get_dashboard_summary

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary", response_model=ResponseEnvelope[Dict[str, Any]])
def dashboard_summary(
    user: dict = Depends(require_roles("ADMIN", "AUDITOR", "HOSPITAL")),
    db: Session = Depends(get_db),
) -> ResponseEnvelope[Dict[str, Any]]:
    hosp_id = user.get("hospital_id") if user.get("role") == "HOSPITAL" else None
    summary = get_dashboard_summary(db, hospital_id=hosp_id)
    return ResponseEnvelope(
        data=summary,
        meta={"request_id": request_id_ctx.get("-")},
    )
