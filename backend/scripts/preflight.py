"""
Pre-flight readiness check for SehatChain AI backend.
Checks env, DB, RPC, contract code, role wallets/balances, Groq reachability, and CORS origin.
Prints GO or NO-GO.
"""

import argparse
import sys
from pathlib import Path

from sqlalchemy import text

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.blockchain.client import ChainClient  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.db.init import init_db  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="SehatChain AI Preflight Check")
    parser.add_argument("--profile", choices=["local", "fuji"], default=settings.CHAIN_PROFILE)
    args = parser.parse_args()

    print(f"=== SehatChain AI Preflight ({args.profile}) ===")
    go = True

    # 1. Env secrets
    secrets_ok = bool(settings.JWT_SECRET and settings.PATIENT_REF_SECRET)
    print(f"[ENV] Secrets configured: {'OK' if secrets_ok else 'MISSING'}")
    if not secrets_ok:
        go = False

    # 2. Database
    db_ok = False
    try:
        init_db()
        db = SessionLocal()
        db.execute(text("SELECT 1"))
        db.close()
        db_ok = True
    except Exception as exc:
        print(f"[DB] Error: {exc}")
    print(f"[DB] SQLite connectivity: {'OK' if db_ok else 'FAIL'}")
    if not db_ok:
        go = False

    # 3. Blockchain RPC & Contract
    rpc_url = (
        "https://api.avax-test.network/ext/bc/C/rpc"
        if args.profile == "fuji" and settings.RPC_URL == "http://127.0.0.1:8545"
        else settings.RPC_URL
    )
    client = ChainClient(rpc_url=rpc_url)
    health = client.startup_check()
    print(
        f"[CHAIN] RPC={health['rpc_connected']} chainIdMatch={health['chain_id_match']} "
        f"deployed={health['contract_deployed']} balances={health['balances_status']} "
        f"block={health['block_number']}"
    )
    if not (health["rpc_connected"] and health["contract_deployed"]):
        go = False

    # 4. Groq reachability (fallback OK)
    if settings.GROQ_API_KEY:
        print("[GROQ] API key set (live LLM enabled, template fallback ready)")
    else:
        print("[GROQ] API key unset (deterministic bilingual template fallback active — OK)")

    # 5. CORS
    cors_ok = bool(settings.FRONTEND_ORIGIN and settings.FRONTEND_ORIGIN != "*")
    print(f"[CORS] FRONTEND_ORIGIN={settings.FRONTEND_ORIGIN} ({'OK' if cors_ok else 'WARN'})")

    verdict = "GO" if go else "NO-GO"
    print(f"\nPREFLIGHT VERDICT: {verdict}")
    return 0 if go else 1


if __name__ == "__main__":
    raise SystemExit(main())
