import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import DeclarativeBase, relationship


def generate_uuid() -> str:
    return str(uuid.uuid4())


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(50), nullable=False)  # ADMIN, HOSPITAL, AUDITOR
    hospital_id = Column(String(36), ForeignKey("hospitals.id", ondelete="SET NULL"), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    hospital = relationship("Hospital", back_populates="users")


class Hospital(Base):
    __tablename__ = "hospitals"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    name = Column(String(255), nullable=False)
    district = Column(String(100), nullable=True, default="Peshawar")
    wallet_address = Column(String(42), unique=True, nullable=False, index=True)
    registration_status = Column(String(50), default="ACTIVE", nullable=False)  # ACTIVE | SUSPENDED
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    users = relationship("User", back_populates="hospital")
    claims = relationship("Claim", back_populates="hospital")


class Package(Base):
    __tablename__ = "packages"

    code = Column(Integer, primary_key=True)  # 101 to 115
    name = Column(String(255), nullable=False)
    icd_code = Column(String(50), nullable=False, index=True)
    allowed_icd_codes = Column(JSON, nullable=False, default=list)
    rate_pkr = Column(Integer, nullable=False)
    expected_stay_days = Column(Integer, nullable=False, default=2)
    description = Column(Text, nullable=True)

    __table_args__ = (
        CheckConstraint("code BETWEEN 101 AND 115", name="ck_package_code_range"),
        CheckConstraint("rate_pkr > 0", name="ck_package_rate_positive"),
    )


class Patient(Base):
    __tablename__ = "patients"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    patient_ref = Column(String(64), unique=True, nullable=False, index=True)
    family_ref = Column(String(64), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class Claim(Base):
    __tablename__ = "claims"

    claim_id = Column(String(36), primary_key=True, default=generate_uuid)
    claim_ref = Column(String(50), unique=True, nullable=False, index=True)
    hospital_id = Column(String(36), ForeignKey("hospitals.id"), nullable=False, index=True)
    patient_ref = Column(String(64), nullable=False, index=True)
    family_ref = Column(String(64), nullable=False, index=True)
    package_code = Column(Integer, ForeignKey("packages.code"), nullable=False)
    diagnosis_code = Column(String(50), nullable=False, index=True)
    procedure_details = Column(Text, nullable=True)
    admit_date = Column(String(10), nullable=False)
    discharge_date = Column(String(10), nullable=False)
    claim_amount_pkr = Column(Integer, nullable=False)
    document_hash = Column(String(64), nullable=False)
    status = Column(Integer, default=1, nullable=False, index=True)  # 0..5
    risk_score = Column(Integer, default=0, nullable=False)  # 0..100
    risk_level = Column(String(20), default="LOW", nullable=False)
    fingerprint = Column(String(66), nullable=False, index=True)
    patient_confirmed = Column(Boolean, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    hospital = relationship("Hospital", back_populates="claims")
    package = relationship("Package")
    analyses = relationship(
        "ClaimAiAnalysis",
        back_populates="claim",
        order_by="desc(ClaimAiAnalysis.version)",
    )
    audit_logs = relationship(
        "ClaimAuditLog",
        back_populates="claim",
        order_by="desc(ClaimAuditLog.created_at)",
    )
    blockchain_txs = relationship(
        "BlockchainTransaction",
        back_populates="claim",
        order_by="desc(BlockchainTransaction.created_at)",
    )


class ClaimAiAnalysis(Base):
    __tablename__ = "claim_ai_analyses"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    claim_id = Column(String(36), ForeignKey("claims.claim_id"), nullable=False, index=True)
    version = Column(Integer, default=1, nullable=False)
    risk_score = Column(Integer, nullable=False)
    risk_level = Column(String(20), nullable=False)
    flags = Column(JSON, nullable=True)
    breakdown = Column(JSON, nullable=True)
    recommended_action = Column(String(50), nullable=True)
    node_trace = Column(JSON, nullable=True, default=list)
    patient_summary = Column(Text, nullable=True)
    patient_summary_ur = Column(Text, nullable=True)
    auditor_summary = Column(Text, nullable=True)
    analysis_hash = Column(String(66), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    claim = relationship("Claim", back_populates="analyses")


class ClaimAuditLog(Base):
    __tablename__ = "claim_audit_logs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    claim_id = Column(String(36), ForeignKey("claims.claim_id"), nullable=False, index=True)
    action = Column(String(100), nullable=False)
    actor_role = Column(String(50), nullable=False)
    actor_id = Column(String(255), nullable=True)
    from_status = Column(Integer, nullable=False)
    to_status = Column(Integer, nullable=False)
    reason = Column(Text, nullable=True)
    reason_hash = Column(String(66), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    claim = relationship("Claim", back_populates="audit_logs")


class BlockchainTransaction(Base):
    __tablename__ = "blockchain_transactions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    claim_id = Column(String(36), ForeignKey("claims.claim_id"), nullable=True, index=True)
    tx_hash = Column(String(66), nullable=True, index=True)
    status = Column(String(20), default="PENDING", nullable=False)  # PENDING | CONFIRMED | FAILED
    method = Column(String(100), nullable=False)
    block_number = Column(Integer, nullable=True)
    gas_used = Column(Integer, nullable=True)
    retry_count = Column(Integer, default=0, nullable=False)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    claim = relationship("Claim", back_populates="blockchain_txs")


class PatientVerificationToken(Base):
    __tablename__ = "patient_verification_tokens"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    claim_id = Column(String(36), ForeignKey("claims.claim_id"), nullable=False, index=True)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class PatientComplaint(Base):
    __tablename__ = "patient_complaints"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    claim_id = Column(String(36), ForeignKey("claims.claim_id"), nullable=False, index=True)
    complaint_type = Column(String(100), nullable=False)
    details = Column(Text, nullable=False)
    status = Column(String(50), default="OPEN", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class IdempotencyRecord(Base):
    __tablename__ = "idempotency_records"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    idempotency_key = Column(String(128), unique=True, nullable=False, index=True)
    hospital_id = Column(String(36), nullable=False)
    request_hash = Column(String(64), nullable=False)
    claim_id = Column(String(36), ForeignKey("claims.claim_id"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


Index("idx_claims_hospital_status", Claim.hospital_id, Claim.status)
