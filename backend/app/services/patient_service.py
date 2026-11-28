from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.blockchain.client import chain_client
from app.core.errors import AppError
from app.models.entities import (
    Claim,
    ClaimAiAnalysis,
    ClaimAuditLog,
    Package,
    PatientComplaint,
    PatientVerificationToken,
)
from app.schemas.contract import (
    PatientClaimCard,
    PatientComplaintCreate,
    PatientRespondRequest,
)
from app.services.fingerprint import compute_patient_ref, compute_token_hash


def _validate_token_if_present(
    db: Session, claim_id: Optional[str], raw_secret: Optional[str]
) -> Optional[PatientVerificationToken]:
    if not raw_secret:
        return None
    token_hash = compute_token_hash(raw_secret)
    query = db.query(PatientVerificationToken).filter(
        PatientVerificationToken.token_hash == token_hash
    )
    if claim_id:
        query = query.filter(PatientVerificationToken.claim_id == claim_id)
    tok = query.first()
    if not tok:
        raise AppError("INVALID_TOKEN", "Invalid patient verification secret", 401)
    if tok.used:
        raise AppError("INVALID_TOKEN", "Patient verification secret has already been used", 401)
    exp = tok.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > exp:
        raise AppError("TOKEN_EXPIRED", "Patient verification secret has expired", 401)
    return tok


def verify_patient_claims(
    db: Session, cnic_digits: str, verification_secret: Optional[str] = None
) -> List[PatientClaimCard]:
    tok = _validate_token_if_present(db, None, verification_secret)
    patient_ref = compute_patient_ref(cnic_digits)
    query = db.query(Claim).filter(Claim.patient_ref == patient_ref)
    if tok:
        query = query.filter(Claim.claim_id == tok.claim_id)
    claims = query.order_by(Claim.created_at.desc()).all()

    pkg_map = {p.code: p.name for p in db.query(Package).all()}
    cards: List[PatientClaimCard] = []
    for c in claims:
        latest_analysis = (
            db.query(ClaimAiAnalysis)
            .filter(ClaimAiAnalysis.claim_id == c.claim_id)
            .order_by(ClaimAiAnalysis.version.desc())
            .first()
        )
        cards.append(
            PatientClaimCard(
                claim_id=c.claim_id,
                claim_ref=c.claim_ref,
                package_code=c.package_code,
                package_name=pkg_map.get(c.package_code, f"Package {c.package_code}"),
                admit_date=c.admit_date,
                discharge_date=c.discharge_date,
                claim_amount_pkr=c.claim_amount_pkr,
                status=c.status,
                patient_confirmed=c.patient_confirmed,
                patient_summary=latest_analysis.patient_summary if latest_analysis else None,
                patient_summary_ur=latest_analysis.patient_summary_ur if latest_analysis else None,
            )
        )
    return cards


def record_patient_response(db: Session, req: PatientRespondRequest) -> Dict[str, Any]:
    claim = db.query(Claim).filter(Claim.claim_id == req.claim_id).first()
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", f"Claim {req.claim_id} not found", 404)

    tok = _validate_token_if_present(db, claim.claim_id, req.verification_secret)

    if claim.patient_confirmed is not None:
        raise AppError(
            "RESPONSE_ALREADY_RECORDED",
            "Patient response has already been recorded for this claim",
            400,
        )

    old_status = claim.status
    new_status = old_status
    if not req.confirmed and old_status in (1, 2):
        new_status = 5  # ESCALATED

    claim.patient_confirmed = req.confirmed
    claim.status = new_status
    if tok:
        tok.used = True

    db.add(
        ClaimAuditLog(
            claim_id=claim.claim_id,
            action="PATIENT_RESPONDED",
            actor_role="PATIENT",
            actor_id="patient-relayer",
            from_status=old_status,
            to_status=new_status,
            reason=f"Patient confirmed={req.confirmed}",
        )
    )
    db.commit()

    tx_res = chain_client.record_patient_response(claim.claim_id, req.confirmed, db=db)

    return {
        "claim_id": claim.claim_id,
        "status": claim.status,
        "patient_confirmed": req.confirmed,
        "tx_hash": tx_res.get("tx_hash"),
        "blockchain_status": tx_res.get("status", "FAILED"),
    }


def create_patient_complaint(db: Session, req: PatientComplaintCreate) -> PatientComplaint:
    claim = db.query(Claim).filter(Claim.claim_id == req.claim_id).first()
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", f"Claim {req.claim_id} not found", 404)

    complaint = PatientComplaint(
        claim_id=claim.claim_id,
        complaint_type=req.complaint_type,
        details=req.details,
        status="OPEN",
    )
    db.add(complaint)

    old_status = claim.status
    if old_status in (1, 2):
        claim.status = 5  # ESCALATED
        db.add(
            ClaimAuditLog(
                claim_id=claim.claim_id,
                action="PATIENT_COMPLAINT_ESCALATED",
                actor_role="PATIENT",
                actor_id="patient-portal",
                from_status=old_status,
                to_status=5,
                reason=f"Complaint ({req.complaint_type}) submitted",
            )
        )

    db.commit()
    db.refresh(complaint)
    return complaint
