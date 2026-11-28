from app.services.fingerprint import (
    canonical_json_bytes,
    compute_analysis_hash,
    compute_claim_fingerprint,
    compute_family_ref,
    compute_patient_ref,
    compute_reason_hash,
    compute_ref_hash,
    compute_token_hash,
    from_bytes32,
    to_bytes32,
)

# Backwards-compatible aliases
uuid_to_bytes32 = to_bytes32
bytes32_to_uuid = from_bytes32

__all__ = [
    "to_bytes32",
    "from_bytes32",
    "uuid_to_bytes32",
    "bytes32_to_uuid",
    "compute_ref_hash",
    "compute_patient_ref",
    "compute_family_ref",
    "canonical_json_bytes",
    "compute_claim_fingerprint",
    "compute_analysis_hash",
    "compute_reason_hash",
    "compute_token_hash",
]
