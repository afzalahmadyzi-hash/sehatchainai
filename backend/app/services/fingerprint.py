import hashlib
import hmac
import json
import uuid
from typing import Any, Dict

from app.core.config import settings


def to_bytes32(val: str | uuid.UUID) -> str:
    """
    Encode a UUID into a 32-byte hex string (0x prefixed):
    bytes32 = "0x" + uuid.hex.rjust(64, "0")
    """
    if isinstance(val, str):
        val = uuid.UUID(val)
    return "0x" + val.hex.rjust(64, "0")


def from_bytes32(val: str) -> uuid.UUID:
    """Decode a 32-byte hex string back into a UUID."""
    cleaned = val.lower().removeprefix("0x")
    return uuid.UUID(cleaned[-32:])


def compute_ref_hash(secret: str, digits: str) -> str:
    """HMAC-SHA256 hex64 of numeric CNIC digits."""
    cleaned_digits = "".join(filter(str.isdigit, digits))
    return hmac.new(
        secret.encode("utf-8"),
        cleaned_digits.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def compute_patient_ref(cnic_digits: str) -> str:
    return compute_ref_hash(settings.PATIENT_REF_SECRET, cnic_digits)


def compute_family_ref(family_digits: str) -> str:
    return compute_ref_hash(settings.PATIENT_REF_SECRET, family_digits)


def canonical_json_bytes(data: Dict[str, Any]) -> bytes:
    """Canonical JSON: sorted keys, separators (',', ':'), UTF-8."""
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode(
        "utf-8"
    )


def compute_claim_fingerprint(
    claim_id: str,
    hospital_id: str,
    patient_ref: str,
    family_ref: str,
    package_code: int,
    diagnosis_code: str,
    admit_date: str,
    discharge_date: str,
    claim_amount_pkr: int,
    document_hash: str,
) -> str:
    """
    SHA-256 of canonical JSON across the 10 binding claim fields.
    Returns 0x-prefixed bytes32 hex64 string.
    """
    payload = {
        "claim_id": str(claim_id),
        "hospital_id": str(hospital_id),
        "patient_ref": str(patient_ref),
        "family_ref": str(family_ref),
        "package_code": int(package_code),
        "diagnosis_code": str(diagnosis_code),
        "admit_date": str(admit_date),
        "discharge_date": str(discharge_date),
        "claim_amount_pkr": int(claim_amount_pkr),
        "document_hash": str(document_hash),
    }
    return "0x" + hashlib.sha256(canonical_json_bytes(payload)).hexdigest()


def compute_analysis_hash(stored_analysis: Dict[str, Any]) -> str:
    """analysisHash = SHA-256 of canonical JSON of the stored analysis."""
    return "0x" + hashlib.sha256(canonical_json_bytes(stored_analysis)).hexdigest()


def compute_reason_hash(claim_id: str, decision: int, reason_text: str) -> str:
    """reasonHash = SHA-256 of claim_id + '|' + decision + '|' + reason_text."""
    content = f"{claim_id}|{decision}|{reason_text}".encode("utf-8")
    return "0x" + hashlib.sha256(content).hexdigest()


def compute_token_hash(raw_secret: str) -> str:
    """SHA-256 hex64 of patient verification secret."""
    return hashlib.sha256(raw_secret.encode("utf-8")).hexdigest()
