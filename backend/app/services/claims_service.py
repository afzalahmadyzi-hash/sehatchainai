import hashlib
import json
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Tuple

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ai.explainer import generate_bilingual_summary
from app.ai.ml_model import evaluate_ml_pattern
from app.ai.rules import evaluate_all_rules
from app.ai.scoring import aggregate_risk_score
from app.blockchain.client import chain_client
from app.core.config import settings
from app.core.errors import AppError
from app.core.logging import logger
from app.models.entities import (
    BlockchainTransaction,
    Claim,
    ClaimAiAnalysis,
    ClaimAuditLog,
    Hospital,
    IdempotencyRecord,
    Package,
    Patient,
    PatientVerificationToken,
)
from app.schemas.contract import ClaimCreate, ClaimResponse
from app.services.fingerprint import (
    compute_analysis_hash,
    compute_claim_fingerprint,
    compute_family_ref,
    compute_patient_ref,
    compute_reason_hash,
    compute_token_hash,
)


def _claim_to_response(
    claim: Claim, patient_verification_secret: Optional[str] = None
) -> ClaimResponse:
    return ClaimResponse(
        claim_id=claim.claim_id,
        claim_ref=claim.claim_ref,
        hospital_id=claim.hospital_id,
        patient_ref=claim.patient_ref,
        family_ref=claim.family_ref,
        package_code=claim.package_code,
        diagnosis_code=claim.diagnosis_code,
        procedure_details=claim.procedure_details,
        admit_date=claim.admit_date,
        discharge_date=claim.discharge_date,
        claim_amount_pkr=claim.claim_amount_pkr,
        document_hash=claim.document_hash,
        status=claim.status,
        risk_score=claim.risk_score,
        risk_level=claim.risk_level,
        fingerprint=claim.fingerprint,
        patient_confirmed=claim.patient_confirmed,
        patient_verification_secret=patient_verification_secret,
        created_at=claim.created_at,
        updated_at=claim.updated_at,
    )


def create_claim(
    db: Session,
    user: Dict[str, Any],
    req: ClaimCreate,
    idempotency_key: Optional[str] = None,
) -> Tuple[ClaimResponse, bool]:
    """
    Validate and persist a new claim in SUBMITTED (1) state.
    Returns (ClaimResponse, is_new).
    """
    hospital_id = user.get("hospital_id")
    if not hospital_id:
        raise AppError("NO_HOSPITAL_ATTACHED", "User is not attached to any hospital", 400)

    hospital = db.query(Hospital).filter(Hospital.id == hospital_id).first()
    if not hospital or hospital.registration_status != "ACTIVE":
        raise AppError(
            "HOSPITAL_NOT_REGISTERED",
            "Submitting hospital is not registered or is suspended",
            403,
        )

    # Idempotency check
    req_hash = hashlib.sha256(
        json.dumps(req.model_dump(), sort_keys=True).encode("utf-8")
    ).hexdigest()
    if idempotency_key:
        existing_idem = (
            db.query(IdempotencyRecord)
            .filter(IdempotencyRecord.idempotency_key == idempotency_key)
            .first()
        )
        if existing_idem:
            if existing_idem.request_hash != req_hash:
                raise AppError(
                    "IDEMPOTENCY_CONFLICT",
                    "Idempotency-Key reused with different request payload",
                    409,
                )
            existing_claim = (
                db.query(Claim).filter(Claim.claim_id == existing_idem.claim_id).first()
            )
            if existing_claim:
                return _claim_to_response(existing_claim), False

    package = db.query(Package).filter(Package.code == req.package_code).first()
    if not package:
        raise AppError("PACKAGE_NOT_FOUND", f"Package code {req.package_code} not found", 404)

    # ICD-10 allow-list validation
    dx_upper = req.diagnosis_code.strip().upper()
    allowed = [a.upper() for a in (package.allowed_icd_codes or [package.icd_code])]
    if not any(dx_upper == a or dx_upper.startswith(a.split(".")[0]) for a in allowed):
        raise AppError(
            "INVALID_DIAGNOSIS",
            f"Diagnosis code {req.diagnosis_code} is not allowed for package {package.code}",
            400,
        )

    # Date validation
    admit_dt = datetime.strptime(req.admit_date, "%Y-%m-%d").date()
    discharge_dt = datetime.strptime(req.discharge_date, "%Y-%m-%d").date()
    if discharge_dt < admit_dt:
        raise AppError("INVALID_DATES", "Discharge date cannot be before admit date", 400)

    # Package rate ceiling validation
    if req.claim_amount_pkr > package.rate_pkr:
        raise AppError(
            "AMOUNT_ABOVE_RATE",
            f"Claim amount PKR {req.claim_amount_pkr:,} exceeds package ceiling PKR {package.rate_pkr:,}",
            400,
        )

    # Pseudonymization (Rule 1: raw CNIC never stored or logged)
    patient_ref = compute_patient_ref(req.cnic_digits)
    family_ref = compute_family_ref(req.family_digits)

    if not db.query(Patient).filter(Patient.patient_ref == patient_ref).first():
        db.add(Patient(patient_ref=patient_ref, family_ref=family_ref))

    claim_id = str(uuid.uuid4())
    seq = db.query(func.count(Claim.claim_id)).scalar() or 0
    claim_ref = f"SC-2026-{seq + 1:06d}"

    fingerprint = compute_claim_fingerprint(
        claim_id=claim_id,
        hospital_id=hospital_id,
        patient_ref=patient_ref,
        family_ref=family_ref,
        package_code=req.package_code,
        diagnosis_code=req.diagnosis_code,
        admit_date=req.admit_date,
        discharge_date=req.discharge_date,
        claim_amount_pkr=req.claim_amount_pkr,
        document_hash=req.document_hash,
    )

    claim = Claim(
        claim_id=claim_id,
        claim_ref=claim_ref,
        hospital_id=hospital_id,
        patient_ref=patient_ref,
        family_ref=family_ref,
        package_code=req.package_code,
        diagnosis_code=req.diagnosis_code,
        procedure_details=req.procedure_details,
        admit_date=req.admit_date,
        discharge_date=req.discharge_date,
        claim_amount_pkr=req.claim_amount_pkr,
        document_hash=req.document_hash,
        status=1,  # SUBMITTED
        risk_score=0,
        risk_level="LOW",
        fingerprint=fingerprint,
    )
    db.add(claim)
    db.flush()

    # Patient verification secret (returned once, stored as SHA-256 with 7-day expiry)
    raw_secret = secrets.token_urlsafe(24)
    db.add(
        PatientVerificationToken(
            claim_id=claim_id,
            token_hash=compute_token_hash(raw_secret),
            expires_at=datetime.now(timezone.utc) + timedelta(days=7),
            used=False,
        )
    )

    if idempotency_key:
        db.add(
            IdempotencyRecord(
                idempotency_key=idempotency_key,
                hospital_id=hospital_id,
                request_hash=req_hash,
                claim_id=claim_id,
            )
        )

    db.add(
        ClaimAuditLog(
            claim_id=claim_id,
            action="CLAIM_SUBMITTED",
            actor_role="HOSPITAL",
            actor_id=user.get("sub"),
            from_status=0,
            to_status=1,
            reason="Claim submitted by hospital",
        )
    )
    db.add(
        BlockchainTransaction(
            claim_id=claim_id,
            status="PENDING",
            method="registerClaim",
        )
    )
    db.commit()
    db.refresh(claim)

    return _claim_to_response(claim, patient_verification_secret=raw_secret), True


def run_claim_analysis(
    db: Session, claim_id: str, actor_role: str = "AI_AGENT", sync_chain: bool = True
) -> ClaimAiAnalysis:
    if settings.WORKFLOW_ENGINE.lower() == "langgraph":
        from app.workflows.langgraph_investigation import run_langgraph_investigation

        claim_exists = db.query(Claim).filter(Claim.claim_id == claim_id).first()
        if not claim_exists:
            raise AppError("CLAIM_NOT_FOUND", f"Claim {claim_id} not found", 404)
        return run_langgraph_investigation(
            db, claim_id, actor_role=actor_role, sync_chain=sync_chain
        )

    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", f"Claim {claim_id} not found", 404)

    package = db.query(Package).filter(Package.code == claim.package_code).first()
    hospital = db.query(Hospital).filter(Hospital.id == claim.hospital_id).first()
    if not package or not hospital:
        raise AppError("INTERNAL_ERROR", "Missing package or hospital reference", 500)

    findings = evaluate_all_rules(claim, package, hospital, db)
    ml_finding = evaluate_ml_pattern(hospital.id, db)
    if ml_finding:
        findings.append(ml_finding)

    risk_score, risk_level, breakdown, recommended_action = aggregate_risk_score(findings)
    flags_dicts = [f.to_dict() for f in findings]

    summaries = generate_bilingual_summary(
        package_name=package.name,
        claimed_pkr=claim.claim_amount_pkr,
        risk_score=risk_score,
        risk_level=risk_level,
        flags=flags_dicts,
    )

    prev_max = (
        db.query(func.max(ClaimAiAnalysis.version))
        .filter(ClaimAiAnalysis.claim_id == claim.claim_id)
        .scalar()
        or 0
    )
    next_version = prev_max + 1

    canonical_payload = {
        "claim_id": claim.claim_id,
        "version": next_version,
        "risk_score": risk_score,
        "risk_level": risk_level,
        "flags": flags_dicts,
        "breakdown": breakdown,
        "recommended_action": recommended_action,
    }
    analysis_hash = compute_analysis_hash(canonical_payload)

    analysis = ClaimAiAnalysis(
        claim_id=claim.claim_id,
        version=next_version,
        risk_score=risk_score,
        risk_level=risk_level,
        flags=flags_dicts,
        breakdown=breakdown,
        recommended_action=recommended_action,
        patient_summary=summaries["summary_en"],
        patient_summary_ur=summaries["summary_ur"],
        auditor_summary=(
            f"Claim {claim.claim_ref} scored {risk_score}/100 ({risk_level}). "
            f"Recommended: {recommended_action}. "
            f"Flags: {', '.join(f['code'] for f in flags_dicts) or 'None'}."
        ),
        analysis_hash=analysis_hash,
    )
    db.add(analysis)

    old_status = claim.status
    new_status = old_status
    if old_status == 1:  # SUBMITTED
        new_status = 5 if risk_score >= 80 else 2

    claim.risk_score = risk_score
    claim.risk_level = risk_level
    claim.status = new_status

    db.add(
        ClaimAuditLog(
            claim_id=claim.claim_id,
            action="AI_ANALYSIS_COMPLETED",
            actor_role=actor_role,
            actor_id="ai-engine-v1",
            from_status=old_status,
            to_status=new_status,
            reason=f"Risk score {risk_score}/100 ({risk_level}); {len(flags_dicts)} flags.",
            reason_hash=analysis_hash,
        )
    )
    db.commit()
    db.refresh(analysis)

    if sync_chain:
        chain_client.record_analysis(
            claim_id=claim.claim_id,
            risk_score=risk_score,
            analysis_hash=analysis_hash,
            db=db,
        )

    return analysis


def record_auditor_decision(
    db: Session,
    claim_id: str,
    user: Dict[str, Any],
    decision: int,
    reason_text: str,
) -> Dict[str, Any]:
    if decision not in (3, 4, 5):
        raise AppError(
            "INVALID_DECISION", "Decision must be 3 (APPROVED), 4 (REJECTED), or 5 (ESCALATED)", 400
        )

    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", f"Claim {claim_id} not found", 404)

    current = claim.status
    valid = (decision in (3, 4) and current in (2, 5)) or (decision == 5 and current in (1, 2))
    if not valid:
        raise AppError(
            "INVALID_TRANSITION",
            f"Cannot transition claim from status {current} to {decision}",
            400,
        )

    reason_hash = compute_reason_hash(claim.claim_id, decision, reason_text)
    tx_res = chain_client.record_decision(
        claim_id=claim.claim_id,
        decision=decision,
        reason_hash=reason_hash,
        db=db,
    )

    claim.status = decision
    db.add(
        ClaimAuditLog(
            claim_id=claim.claim_id,
            action="AUDITOR_DECISION",
            actor_role="AUDITOR",
            actor_id=user.get("sub"),
            from_status=current,
            to_status=decision,
            reason=reason_text,
            reason_hash=reason_hash,
        )
    )
    db.commit()

    return {
        "claim_id": claim.claim_id,
        "decision": decision,
        "status": claim.status,
        "reason_hash": reason_hash,
        "tx_hash": tx_res.get("tx_hash"),
        "blockchain_status": tx_res.get("status", "FAILED"),
    }


def verify_claim_integrity(db: Session, claim_id: str) -> Dict[str, Any]:
    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    if not claim:
        raise AppError("CLAIM_NOT_FOUND", f"Claim {claim_id} not found", 404)

    recomputed = compute_claim_fingerprint(
        claim_id=claim.claim_id,
        hospital_id=claim.hospital_id,
        patient_ref=claim.patient_ref,
        family_ref=claim.family_ref,
        package_code=claim.package_code,
        diagnosis_code=claim.diagnosis_code,
        admit_date=claim.admit_date,
        discharge_date=claim.discharge_date,
        claim_amount_pkr=claim.claim_amount_pkr,
        document_hash=claim.document_hash,
    )

    on_chain = chain_client.get_claim(claim.claim_id)
    on_chain_fp = on_chain.get("fingerprint") if on_chain else None
    chain_verified = chain_client.verify_claim(claim.claim_id, recomputed)

    if chain_verified is True and recomputed == claim.fingerprint:
        verdict = "VERIFIED"
        result_code = "VERIFIED"
        verified = True
    elif chain_verified is False or recomputed != claim.fingerprint:
        verdict = "MISMATCH"
        result_code = "MISMATCH"
        verified = False
    else:
        # Chain offline or claim not yet on chain
        verdict = "CHAIN_UNAVAILABLE"
        result_code = "NOT_ON_CHAIN"
        verified = None

    return {
        "claim_id": claim.claim_id,
        "verdict": verdict,
        "result": result_code,
        "verified": verified,
        "local_fingerprint": recomputed,
        "chain_fingerprint": on_chain_fp,
        "recomputed_fingerprint": recomputed,
        "stored_fingerprint": claim.fingerprint,
        "on_chain_fingerprint": on_chain_fp,
    }


def background_register_and_analyze(claim_id: str, session_factory: Any) -> None:
    """Background task: register claim on-chain then run AI analysis."""
    db: Session = session_factory()
    try:
        claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
        if not claim:
            return
        pending_tx = (
            db.query(BlockchainTransaction)
            .filter(
                BlockchainTransaction.claim_id == claim_id,
                BlockchainTransaction.method == "registerClaim",
                BlockchainTransaction.status == "PENDING",
            )
            .order_by(BlockchainTransaction.created_at.desc())
            .first()
        )
        chain_client.register_claim(
            claim_id=claim.claim_id,
            package_code=claim.package_code,
            amount_pkr=claim.claim_amount_pkr,
            fingerprint=claim.fingerprint,
            hospital_id=claim.hospital_id,
            db=db,
            existing_tx=pending_tx,
        )
        run_claim_analysis(db, claim_id, actor_role="AI_AGENT", sync_chain=True)
    except Exception as exc:
        logger.warning("background_pipeline_error claim=%s err=%s", claim_id, type(exc).__name__)
    finally:
        db.close()
