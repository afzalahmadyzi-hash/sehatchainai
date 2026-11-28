from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.logging import request_id_ctx
from app.db.session import get_db
from app.models.entities import Package
from app.schemas.contract import PackageResponse, ResponseEnvelope

router = APIRouter(prefix="/packages", tags=["Packages"])


@router.get("", response_model=ResponseEnvelope[List[PackageResponse]])
def list_packages(db: Session = Depends(get_db)) -> ResponseEnvelope[List[PackageResponse]]:
    pkgs = db.query(Package).order_by(Package.code.asc()).all()
    return ResponseEnvelope(
        data=[PackageResponse.model_validate(p) for p in pkgs],
        meta={"total": len(pkgs), "request_id": request_id_ctx.get("-")},
    )
