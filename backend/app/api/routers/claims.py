from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.blockchain.client import chain_client
from app.core.config import settings
from app.core.errors import AppError
from app.core.logging import request_id_ctx
from app.core.security import get_current_user, require_roles
from app.db.session import SessionLocal, get_db
from app.models.entities import BlockchainTransaction, Claim, ClaimAiAnalysis
from app.schemas.contract import (
    BlockchainInfoResponse,
    BlockchainTxResponse,
    ClaimAnalysisResponse,
    ClaimCreate,
    ClaimResponse,
    DecisionCreate,
    DecisionResponse,
    ResponseEnvelope,
    VerifyClaimResponse,
)
from app.services.claims_service import (
    _claim_to_response,
    background_register_and_analyze,
    create_claim,
    record_auditor_decision,
    run_claim_analysis,
    verify_claim_integrity,
)

router = APIRouter(prefix="/claims", tags=["Claims"])


def _resolve_claim_for_user(db: Session, claim_id_or_ref: str, user: dict) -> Claim:
    claim = (
        db.query(Claim)
        .filter(or_(Claim.claim_id == claim_id_or_ref, Claim.claim_ref == claim_id_or_ref))
        .first()
    )
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", f"Claim {claim_id_or_ref} not found", 404)
    if user.get("role") == "HOSPITAL" and claim.hospital_id != user.get("hospital_id"):
        # IDOR protection: hospital cannot read another hospital's claim
        raise AppError("CLAIM_NOT_FOUND", f"Claim {claim_id_or_ref} not found", 404)
    return claim


@router.post(
    "", response_model=ResponseEnvelope[ClaimResponse], status_code=status.HTTP_201_CREATED
)
def submit_claim(
    payload: ClaimCreate,
    response: Response,
    background_tasks: BackgroundTasks,
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    user: dict = Depends(require_roles("HOSPITAL")),
    db: Session = Depends(get_db),
) -> ResponseEnvelope[ClaimResponse]:
    claim_resp, is_new = create_claim(db, user, payload, idempotency_key=idempotency_key)
    if is_new:
        background_tasks.add_task(
            background_register_and_analyze, claim_resp.claim_id, SessionLocal
        )
    else:
        response.status_code = status.HTTP_200_OK
    return ResponseEnvelope(
        data=claim_resp,
        meta={"idempotent_replay": not is_new, "request_id": request_id_ctx.get("-")},
    )


@router.get("", response_model=ResponseEnvelope[List[ClaimResponse]])
def list_claims(
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    status_filter: Optional[int] = Query(None, alias="status"),
    risk_level: Optional[str] = None,
    hospital_id: Optional[str] = None,
    search: Optional[str] = None,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResponseEnvelope[List[ClaimResponse]]:
    query = db.query(Claim)
    if user.get("role") == "HOSPITAL":
        query = query.filter(Claim.hospital_id == user.get("hospital_id"))
    elif hospital_id:
        query = query.filter(Claim.hospital_id == hospital_id)

    if status_filter is not None:
        query = query.filter(Claim.status == status_filter)
    if risk_level:
        query = query.filter(Claim.risk_level == risk_level.upper())
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(or_(Claim.claim_ref.ilike(term), Claim.claim_id.ilike(term)))

    total = query.count()
    items = query.order_by(Claim.created_at.desc()).offset((page - 1) * size).limit(size).all()
    pages = (total + size - 1) // size if total > 0 else 1

    return ResponseEnvelope(
        data=[_claim_to_response(c) for c in items],
        meta={
            "page": page,
            "size": size,
            "total": total,
            "pages": pages,
            "request_id": request_id_ctx.get("-"),
        },
    )


@router.get("/{claim_id}", response_model=ResponseEnvelope[ClaimResponse])
def get_claim(
    claim_id: str,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResponseEnvelope[ClaimResponse]:
    claim = _resolve_claim_for_user(db, claim_id, user)
    return ResponseEnvelope(
        data=_claim_to_response(claim),
        meta={"request_id": request_id_ctx.get("-")},
    )


@router.post("/{claim_id}/analyze", response_model=ResponseEnvelope[ClaimAnalysisResponse])
def analyze_claim(
    claim_id: str,
    _user: dict = Depends(require_roles("AUDITOR", "ADMIN")),
    db: Session = Depends(get_db),
) -> ResponseEnvelope[ClaimAnalysisResponse]:
    claim = (
        db.query(Claim).filter(or_(Claim.claim_id == claim_id, Claim.claim_ref == claim_id)).first()
    )
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", f"Claim {claim_id} not found", 404)
    analysis = run_claim_analysis(db, claim.claim_id, actor_role="AI_AGENT", sync_chain=True)
    return ResponseEnvelope(
        data=ClaimAnalysisResponse.model_validate(analysis),
        meta={"request_id": request_id_ctx.get("-")},
    )


@router.get("/{claim_id}/analysis", response_model=ResponseEnvelope[ClaimAnalysisResponse])
def get_claim_analysis(
    claim_id: str,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResponseEnvelope[ClaimAnalysisResponse]:
    claim = _resolve_claim_for_user(db, claim_id, user)
    analysis = (
        db.query(ClaimAiAnalysis)
        .filter(ClaimAiAnalysis.claim_id == claim.claim_id)
        .order_by(ClaimAiAnalysis.version.desc())
        .first()
    )
    if not analysis:
        raise AppError("ANALYSIS_NOT_FOUND", "No AI analysis recorded for this claim yet", 404)
    return ResponseEnvelope(
        data=ClaimAnalysisResponse.model_validate(analysis),
        meta={"request_id": request_id_ctx.get("-")},
    )


@router.post("/{claim_id}/decisions", response_model=ResponseEnvelope[DecisionResponse])
def submit_decision(
    claim_id: str,
    payload: DecisionCreate,
    user: dict = Depends(require_roles("AUDITOR")),
    db: Session = Depends(get_db),
) -> ResponseEnvelope[DecisionResponse]:
    claim = (
        db.query(Claim).filter(or_(Claim.claim_id == claim_id, Claim.claim_ref == claim_id)).first()
    )
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", f"Claim {claim_id} not found", 404)
    result = record_auditor_decision(
        db, claim.claim_id, user, payload.decision, payload.reason_text
    )
    return ResponseEnvelope(
        data=DecisionResponse(**result),
        meta={"request_id": request_id_ctx.get("-")},
    )


@router.post("/{claim_id}/verify", response_model=ResponseEnvelope[VerifyClaimResponse])
def verify_claim(
    claim_id: str,
    db: Session = Depends(get_db),
) -> ResponseEnvelope[VerifyClaimResponse]:
    claim = (
        db.query(Claim).filter(or_(Claim.claim_id == claim_id, Claim.claim_ref == claim_id)).first()
    )
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", f"Claim {claim_id} not found", 404)
    result = verify_claim_integrity(db, claim.claim_id)
    return ResponseEnvelope(
        data=VerifyClaimResponse(**result),
        meta={"request_id": request_id_ctx.get("-")},
    )


@router.get("/{claim_id}/blockchain", response_model=ResponseEnvelope[BlockchainInfoResponse])
def get_claim_blockchain(
    claim_id: str,
    db: Session = Depends(get_db),
) -> ResponseEnvelope[BlockchainInfoResponse]:
    claim = (
        db.query(Claim).filter(or_(Claim.claim_id == claim_id, Claim.claim_ref == claim_id)).first()
    )
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", f"Claim {claim_id} not found", 404)

    txs = (
        db.query(BlockchainTransaction)
        .filter(BlockchainTransaction.claim_id == claim.claim_id)
        .order_by(BlockchainTransaction.created_at.desc())
        .all()
    )
    on_chain_record = chain_client.get_claim(claim.claim_id)
    status_events = chain_client.get_status_events(claim.claim_id)

    tx_responses = []
    for t in txs:
        item = BlockchainTxResponse.model_validate(t)
        item.explorer_url = settings.tx_explorer_url(t.tx_hash)
        tx_responses.append(item)

    return ResponseEnvelope(
        data=BlockchainInfoResponse(
            claim_id=claim.claim_id,
            on_chain_record=on_chain_record,
            status_events=status_events,
            transactions=tx_responses,
        ),
        meta={"request_id": request_id_ctx.get("-")},
    )
