from typing import Any, Dict

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.blockchain.client import chain_client
from app.core.logging import request_id_ctx
from app.db.session import get_db
from app.schemas.contract import ResponseEnvelope

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("", response_model=ResponseEnvelope[Dict[str, Any]])
def health_check(db: Session = Depends(get_db)) -> ResponseEnvelope[Dict[str, Any]]:
    db_status = "CONNECTED"
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_status = "DISCONNECTED"

    chain_info = chain_client.health_check()

    return ResponseEnvelope(
        data={
            "status": "OK" if db_status == "CONNECTED" else "DEGRADED",
            "database": db_status,
            "blockchain": chain_info,
        },
        meta={"request_id": request_id_ctx.get("-")},
    )
