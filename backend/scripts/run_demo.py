"""
One-command deterministic demo runner for the 9 benchmark KP Sehat Card claims.
Usage: python scripts/run_demo.py --profile local|fuji --pause 0.5
"""

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.blockchain.client import chain_client  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.db.init import init_db  # noqa: E402
from app.db.seed import seed_database  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.models.entities import Base, BlockchainTransaction, Claim, Hospital  # noqa: E402
from app.services.claims_service import run_claim_analysis  # noqa: E402
from data.generate_kp import generate_kp_dataset, load_synthetic_into_db  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Run 9 SehatChain demo claims")
    parser.add_argument("--profile", choices=["local", "fuji"], default=settings.CHAIN_PROFILE)
    parser.add_argument("--pause", type=float, default=0.0, help="Seconds to pause between claims")
    args = parser.parse_args()

    print(f"=== SehatChain AI Demo Runner (profile={args.profile}) ===")

    # 1. Fresh DB + synthetic baseline + 9 demo claims
    Base.metadata.drop_all(bind=engine)
    init_db()
    ds = generate_kp_dataset()
    db = SessionLocal()
    try:
        seed_database(db)
        load_synthetic_into_db(db, ds)

        # Ensure demo hospitals are registered on-chain if node is live
        if chain_client.is_connected() and chain_client.contract:
            for h in db.query(Hospital).filter(Hospital.registration_status == "ACTIVE").limit(4).all():
                chain_client.register_hospital(h.wallet_address, h.id, db=db)

        demo_path = BACKEND_ROOT / "data" / "kp_synthetic" / "demo_claims.json"
        demo_claims: List[Dict[str, Any]] = json.loads(demo_path.read_text(encoding="utf-8"))

        summary_rows: List[Dict[str, Any]] = []
        for dc in demo_claims:
            db.query(Claim).filter(
                (Claim.claim_ref == dc["claim_ref"]) & (Claim.claim_id != dc["claim_id"])
            ).delete()
            if not db.query(Claim).filter(Claim.claim_id == dc["claim_id"]).first():
                db.add(
                    Claim(
                        claim_id=dc["claim_id"],
                        claim_ref=dc["claim_ref"],
                        hospital_id=dc["hospital_id"],
                        patient_ref=dc["patient_ref"],
                        family_ref=dc["family_ref"],
                        package_code=dc["package_code"],
                        diagnosis_code=dc["diagnosis_code"],
                        admit_date=dc["admit_date"],
                        discharge_date=dc["discharge_date"],
                        claim_amount_pkr=dc["claim_amount_pkr"],
                        document_hash=dc["document_hash"],
                        status=1,
                        risk_score=0,
                        risk_level="LOW",
                        fingerprint=dc["fingerprint"],
                    )
                )
            db.commit()

            # Register on chain if active hospital & chain connected
            tx_hash = None
            hosp = db.query(Hospital).filter(Hospital.id == dc["hospital_id"]).first()
            if chain_client.is_connected() and chain_client.contract and hosp and hosp.registration_status == "ACTIVE":
                res = chain_client.register_claim(
                    claim_id=dc["claim_id"],
                    package_code=dc["package_code"],
                    amount_pkr=dc["claim_amount_pkr"],
                    fingerprint=dc["fingerprint"],
                    hospital_id=dc["hospital_id"],
                    db=db,
                )
                tx_hash = res.get("tx_hash")

            analysis = run_claim_analysis(
                db,
                dc["claim_id"],
                actor_role="AI_AGENT",
                sync_chain=bool(tx_hash),
            )
            claim = db.query(Claim).filter(Claim.claim_id == dc["claim_id"]).first()
            latest_tx = (
                db.query(BlockchainTransaction)
                .filter(BlockchainTransaction.claim_id == dc["claim_id"])
                .order_by(BlockchainTransaction.created_at.desc())
                .first()
            )
            explorer = settings.tx_explorer_url(latest_tx.tx_hash if latest_tx else tx_hash)
            summary_rows.append(
                {
                    "demo_id": dc["demo_id"],
                    "claim_ref": dc["claim_ref"],
                    "archetype": dc["fraud_archetype"],
                    "score": analysis.risk_score,
                    "level": analysis.risk_level,
                    "status": claim.status if claim else -1,
                    "tx": (latest_tx.tx_hash if latest_tx else tx_hash) or "OFFLINE",
                    "explorer": explorer or "-",
                }
            )
            print(
                f"[{dc['demo_id']}] {dc['claim_ref']} ({dc['fraud_archetype']}) -> "
                f"score={analysis.risk_score} ({analysis.risk_level}) status={claim.status if claim else -1} "
                f"explorer={explorer or 'local'}"
            )
            if args.pause > 0:
                time.sleep(args.pause)

        print("\n=== DEMO SUMMARY TABLE ===")
        for row in summary_rows:
            print(
                f"{row['demo_id']:4} | {row['claim_ref']:15} | {row['archetype']:20} | "
                f"score={row['score']:3} ({row['level']:8}) | status={row['status']} | tx={row['tx'][:14]}"
            )
    finally:
        db.close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
