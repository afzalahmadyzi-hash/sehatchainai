from datetime import datetime
from typing import Any, Dict, Generic, List, Optional, TypeVar

from pydantic import BaseModel, ConfigDict, Field, field_validator

T = TypeVar("T")


class ResponseEnvelope(BaseModel, Generic[T]):
    data: T
    meta: Optional[Dict[str, Any]] = None


class LoginRequest(BaseModel):
    email: str
    password: str


class LoginData(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    hospital_id: Optional[str] = None
    email: str


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    role: str
    hospital_id: Optional[str] = None
    is_active: bool


class HospitalCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    district: Optional[str] = "Peshawar"
    wallet_address: str = Field(..., pattern=r"^0x[a-fA-F0-9]{40}$")


class HospitalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    district: Optional[str] = None
    wallet_address: str
    registration_status: str
    created_at: datetime


class PackageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    code: int
    name: str
    icd_code: str
    allowed_icd_codes: List[str] = Field(default_factory=list)
    rate_pkr: int
    expected_stay_days: int
    description: Optional[str] = None


class ClaimCreate(BaseModel):
    cnic_digits: str = Field(..., min_length=13, max_length=15)
    family_digits: str = Field(..., min_length=13, max_length=15)
    package_code: int = Field(..., ge=101, le=115)
    diagnosis_code: str = Field(..., min_length=2, max_length=50)
    procedure_details: Optional[str] = None
    admit_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    discharge_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    claim_amount_pkr: int = Field(..., gt=0)
    document_hash: str = Field(..., min_length=64, max_length=64)

    @field_validator("cnic_digits", "family_digits")
    @classmethod
    def validate_digits(cls, v: str) -> str:
        digits = "".join(filter(str.isdigit, v))
        if len(digits) != 13:
            raise ValueError("CNIC must contain exactly 13 digits")
        return digits

    @field_validator("document_hash")
    @classmethod
    def validate_hex64(cls, v: str) -> str:
        cleaned = v.lower().removeprefix("0x")
        if len(cleaned) != 64 or not all(c in "0123456789abcdef" for c in cleaned):
            raise ValueError("document_hash must be a 64-character hex SHA-256 string")
        return cleaned


class ClaimResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    claim_id: str
    claim_ref: str
    hospital_id: str
    patient_ref: str
    family_ref: str
    package_code: int
    diagnosis_code: str
    procedure_details: Optional[str] = None
    admit_date: str
    discharge_date: str
    claim_amount_pkr: int
    document_hash: str
    status: int
    risk_score: int
    risk_level: str
    fingerprint: str
    patient_confirmed: Optional[bool] = None
    patient_verification_secret: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class FindingSchema(BaseModel):
    code: str
    title: str
    category: str
    weight: int
    severity: str
    evidence: Dict[str, Any]


class ClaimAnalysisResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    claim_id: str
    version: int
    risk_score: int
    risk_level: str
    flags: List[Dict[str, Any]] = Field(default_factory=list)
    breakdown: Dict[str, Any] = Field(default_factory=dict)
    recommended_action: Optional[str] = None
    node_trace: List[Dict[str, Any]] = Field(default_factory=list)
    patient_summary: Optional[str] = None
    patient_summary_ur: Optional[str] = None
    auditor_summary: Optional[str] = None
    analysis_hash: str
    created_at: datetime


class DecisionCreate(BaseModel):
    decision: int  # 3=APPROVED, 4=REJECTED, 5=ESCALATED
    reason_text: str = Field(..., min_length=20, max_length=2000)


class DecisionResponse(BaseModel):
    claim_id: str
    decision: int
    status: int
    reason_hash: str
    tx_hash: Optional[str] = None
    blockchain_status: str


class VerifyClaimResponse(BaseModel):
    claim_id: str
    verdict: str  # VERIFIED | MISMATCH | CHAIN_UNAVAILABLE
    result: str = "VERIFIED"  # VERIFIED | MISMATCH | NOT_ON_CHAIN
    verified: Optional[bool] = None
    local_fingerprint: str
    chain_fingerprint: Optional[str] = None
    recomputed_fingerprint: str
    stored_fingerprint: str
    on_chain_fingerprint: Optional[str] = None


class BlockchainTxResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    claim_id: Optional[str] = None
    tx_hash: Optional[str] = None
    explorer_url: Optional[str] = None
    status: str
    method: str
    block_number: Optional[int] = None
    gas_used: Optional[int] = None
    retry_count: int = 0
    error_message: Optional[str] = None
    created_at: datetime


class BlockchainInfoResponse(BaseModel):
    claim_id: str
    on_chain_record: Optional[Dict[str, Any]] = None
    status_events: List[Dict[str, Any]] = Field(default_factory=list)
    transactions: List[BlockchainTxResponse] = Field(default_factory=list)


class PatientVerifyRequest(BaseModel):
    cnic_digits: str = Field(..., min_length=13, max_length=15)
    verification_secret: Optional[str] = None


class PatientClaimCard(BaseModel):
    claim_id: str
    claim_ref: str
    package_code: int
    package_name: str
    admit_date: str
    discharge_date: str
    claim_amount_pkr: int
    status: int
    patient_confirmed: Optional[bool] = None
    patient_summary: Optional[str] = None
    patient_summary_ur: Optional[str] = None


class PatientVerifyResponse(BaseModel):
    claims: List[PatientClaimCard]
    verification_token: Optional[str] = None


class PatientRespondRequest(BaseModel):
    claim_id: str
    confirmed: bool
    verification_secret: Optional[str] = None


class PatientRespondResponse(BaseModel):
    claim_id: str
    status: int
    patient_confirmed: bool
    tx_hash: Optional[str] = None
    blockchain_status: str


class PatientComplaintCreate(BaseModel):
    claim_id: str
    complaint_type: str = Field(
        ..., pattern=r"^(GHOST_PATIENT|OVERBILLING|UNPERFORMED_PROCEDURE|OTHER)$"
    )
    details: str = Field(..., min_length=10, max_length=2000)


class PatientComplaintResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    claim_id: str
    complaint_type: str
    details: str
    status: str
    created_at: datetime
