from app.services.fingerprint import (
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


def test_uuid_bytes32_roundtrip_fixed_vector():
    uid = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    b32 = to_bytes32(uid)
    assert b32 == "0x00000000000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    assert len(b32) == 66
    assert str(from_bytes32(b32)) == uid


def test_hmac_patient_and_family_ref_deterministic():
    secret = "sehatchain-patient-ref-hmac-secret-2026"
    r1 = compute_ref_hash(secret, "17301-1234567-1")
    r2 = compute_ref_hash(secret, "1730112345671")
    assert r1 == r2
    assert len(r1) == 64
    assert compute_patient_ref("1730112345671") == compute_family_ref("17301-1234567-1")


def test_claim_fingerprint_fixed_vector():
    fp1 = compute_claim_fingerprint(
        claim_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        hospital_id="11111111-1111-1111-1111-111111111111",
        patient_ref="1" * 64,
        family_ref="2" * 64,
        package_code=101,
        diagnosis_code="K35",
        admit_date="2026-11-20",
        discharge_date="2026-11-23",
        claim_amount_pkr=48000,
        document_hash="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    )
    # Must match exact SHA-256 of canonical JSON across Dev 1, Dev 2, Dev 3
    assert fp1 == "0x2c0bed765c96a6fced872daedad5aafc15aec58c69dca6254dd73b0e90d5871f"

    # Tampering amount changes fingerprint
    fp2 = compute_claim_fingerprint(
        claim_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        hospital_id="11111111-1111-1111-1111-111111111111",
        patient_ref="1" * 64,
        family_ref="2" * 64,
        package_code=101,
        diagnosis_code="K35",
        admit_date="2026-11-20",
        discharge_date="2026-11-23",
        claim_amount_pkr=48001,
        document_hash="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    )
    assert fp2 != fp1


def test_analysis_reason_and_token_hashes():
    ah = compute_analysis_hash({"risk_score": 15, "flags": []})
    assert ah.startswith("0x") and len(ah) == 66

    rh = compute_reason_hash("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", 3, "Verified")
    assert rh.startswith("0x") and len(rh) == 66

    th = compute_token_hash("my-secret-token")
    assert len(th) == 64
