from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.logging import request_id_ctx
from app.db.session import get_db
from app.schemas.contract import (
    PatientComplaintCreate,
    PatientComplaintResponse,
    PatientRespondRequest,
    PatientRespondResponse,
    PatientVerifyRequest,
    PatientVerifyResponse,
    ResponseEnvelope,
)
from app.services.patient_service import (
    create_patient_complaint,
    record_patient_response,
    verify_patient_claims,
)

router = APIRouter(prefix="/patient", tags=["Patient"])


@router.post("/verify", response_model=ResponseEnvelope[PatientVerifyResponse])
def verify_patient(
    payload: PatientVerifyRequest, db: Session = Depends(get_db)
) -> ResponseEnvelope[PatientVerifyResponse]:
    cards = verify_patient_claims(
        db, cnic_digits=payload.cnic_digits, verification_secret=payload.verification_secret
    )
    return ResponseEnvelope(
        data=PatientVerifyResponse(claims=cards),
        meta={"total": len(cards), "request_id": request_id_ctx.get("-")},
    )


@router.post("/respond", response_model=ResponseEnvelope[PatientRespondResponse])
def respond_patient(
    payload: PatientRespondRequest, db: Session = Depends(get_db)
) -> ResponseEnvelope[PatientRespondResponse]:
    result = record_patient_response(db, payload)
    return ResponseEnvelope(
        data=PatientRespondResponse(**result),
        meta={"request_id": request_id_ctx.get("-")},
    )


@router.post(
    "/complaints",
    response_model=ResponseEnvelope[PatientComplaintResponse],
    status_code=status.HTTP_201_CREATED,
)
def submit_complaint(
    payload: PatientComplaintCreate, db: Session = Depends(get_db)
) -> ResponseEnvelope[PatientComplaintResponse]:
    complaint = create_patient_complaint(db, payload)
    return ResponseEnvelope(
        data=PatientComplaintResponse.model_validate(complaint),
        meta={"request_id": request_id_ctx.get("-")},
    )
