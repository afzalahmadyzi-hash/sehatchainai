"""
Demonstrates database tampering detection:
modifies a stored claim amount, verifies MISMATCH, then restores original value.
"""

import argparse
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.db.session import SessionLocal  # noqa: E402
from app.models.entities import Claim  # noqa: E402
from app.services.claims_service import verify_claim_integrity  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Tamper demo on a stored claim")
    parser.add_argument("--claim-ref", default="SC-2026-000101")
    args = parser.parse_args()

    db = SessionLocal()
    try:
        claim = db.query(Claim).filter(Claim.claim_ref == args.claim_ref).first()
        if not claim:
            print(f"Claim {args.claim_ref} not found. Run run_demo.py first.")
            return 1

        original_amt = claim.claim_amount_pkr
        print(f"1. Original amount for {claim.claim_ref}: PKR {original_amt:,}")

        claim.claim_amount_pkr = original_amt + 50000
        db.commit()
        print(f"2. Tampered DB amount -> PKR {claim.claim_amount_pkr:,}")

        res = verify_claim_integrity(db, claim.claim_id)
        print(f"3. Verification result after tamper: result={res['result']} verdict={res['verdict']}")

        claim.claim_amount_pkr = original_amt
        db.commit()
        restored = verify_claim_integrity(db, claim.claim_id)
        print(f"4. Restored original amount -> result={restored['result']} verdict={restored['verdict']}")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
