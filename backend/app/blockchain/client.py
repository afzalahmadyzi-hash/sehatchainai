import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session
from web3 import Web3

from app.blockchain.tx_manager import tx_manager
from app.core.config import settings
from app.core.logging import logger
from app.models.entities import BlockchainTransaction, Claim
from app.services.fingerprint import to_bytes32

MIN_BALANCE_WEI = Web3.to_wei(0.05, "ether")


class ChainClient:
    """Web3.py client for SehatChainRegistry smart contract on Hardhat / Avalanche Fuji."""

    def __init__(
        self, rpc_url: Optional[str] = None, contract_address: Optional[str] = None
    ) -> None:
        self.rpc_url = rpc_url or settings.RPC_URL
        self.w3 = Web3(Web3.HTTPProvider(self.rpc_url, request_kwargs={"timeout": 5}))
        self.contract_address = (
            contract_address if contract_address is not None else settings.CONTRACT_ADDRESS
        )
        self.abi = self._load_abi()
        self.hospital_keys = settings.load_hospital_keys()
        self.contract = self._init_contract()

    def _load_abi(self) -> Optional[List[Dict[str, Any]]]:
        candidates = [
            Path(settings.ABI_PATH),
            Path(__file__).resolve().parents[3] / "blockchain" / "abi" / "SehatChainRegistry.json",
        ]
        for path in candidates:
            if path.exists():
                try:
                    with open(path, "r", encoding="utf-8") as f:
                        data = json.load(f)
                        return data if isinstance(data, list) else data.get("abi")
                except Exception as exc:
                    logger.warning("abi_load_failed path=%s err=%s", str(path), type(exc).__name__)
        return None

    def _init_contract(self) -> Any:
        if not self.contract_address or not self.abi:
            return None
        try:
            return self.w3.eth.contract(
                address=Web3.to_checksum_address(self.contract_address),
                abi=self.abi,
            )
        except Exception as exc:
            logger.warning("contract_init_failed err=%s", type(exc).__name__)
            return None

    def is_connected(self) -> bool:
        try:
            return bool(self.w3.is_connected())
        except Exception:
            return False

    def startup_check(self) -> Dict[str, Any]:
        rpc_ok = self.is_connected()
        block_number: Optional[int] = None
        chain_id_match = False
        has_code = False
        balances_status = "UNAVAILABLE"

        if rpc_ok:
            try:
                block_number = int(self.w3.eth.block_number)
                chain_id_match = int(self.w3.eth.chain_id) == settings.CHAIN_ID
            except Exception:
                pass
            if self.contract_address:
                try:
                    code = self.w3.eth.get_code(Web3.to_checksum_address(self.contract_address))
                    has_code = len(code) > 0
                except Exception:
                    has_code = False

            # Check our own configured role signer balances without exposing amounts
            low_balance = False
            checked_any = False
            for pk in (
                settings.AGENT_PRIVATE_KEY,
                settings.RELAYER_PRIVATE_KEY,
                settings.AUDITOR_PRIVATE_KEY,
            ):
                if pk:
                    try:
                        addr = self.w3.eth.account.from_key(pk).address
                        bal = self.w3.eth.get_balance(addr)
                        checked_any = True
                        if bal < MIN_BALANCE_WEI:
                            low_balance = True
                            logger.warning("low_wallet_balance role_addr=%s", addr)
                    except Exception:
                        pass
            if checked_any:
                balances_status = "LOW" if low_balance else "OK"

        return {
            "profile": settings.CHAIN_PROFILE,
            "rpc_connected": rpc_ok,
            "block_number": block_number,
            "chain_id": settings.CHAIN_ID,
            "chain_id_match": chain_id_match,
            "contract_address": self.contract_address or None,
            "contract_deployed": has_code,
            "balances_status": balances_status,
        }

    def health_check(self) -> Dict[str, Any]:
        return self.startup_check()

    @staticmethod
    def _hex_to_bytes32(hex_str: str) -> bytes:
        cleaned = hex_str.lower().removeprefix("0x").rjust(64, "0")
        return bytes.fromhex(cleaned)

    def _require_contract(
        self,
        method_name: str,
        claim_id: Optional[str] = None,
        db: Optional[Session] = None,
        existing_tx: Optional[BlockchainTransaction] = None,
    ) -> Optional[Dict[str, Any]]:
        if not self.contract:
            err_msg = "Smart contract address or ABI not configured"
            if db is not None:
                tx_rec = existing_tx or BlockchainTransaction(
                    claim_id=claim_id,
                    status="FAILED",
                    method=method_name,
                    error_message=err_msg,
                )
                if existing_tx is not None:
                    tx_rec.status = "FAILED"
                    tx_rec.error_message = err_msg
                else:
                    db.add(tx_rec)
                db.commit()
            return {
                "tx_hash": None,
                "status": "FAILED",
                "error_message": err_msg,
                "error_code": "CHAIN_UNAVAILABLE",
            }
        return None

    def register_hospital(
        self, wallet_address: str, hospital_id: str, db: Optional[Session] = None
    ) -> Dict[str, Any]:
        if err := self._require_contract("registerHospital", db=db):
            return err
        hosp_bytes = self._hex_to_bytes32(to_bytes32(hospital_id))
        func = self.contract.functions.registerHospital(
            Web3.to_checksum_address(wallet_address), hosp_bytes
        )
        return tx_manager.execute_tx(
            self.w3, func, settings.ADMIN_PRIVATE_KEY, "registerHospital", db=db
        )

    def register_claim(
        self,
        claim_id: str,
        package_code: int,
        amount_pkr: int,
        fingerprint: str,
        hospital_id: str,
        db: Optional[Session] = None,
        existing_tx: Optional[BlockchainTransaction] = None,
    ) -> Dict[str, Any]:
        if err := self._require_contract(
            "registerClaim", claim_id=claim_id, db=db, existing_tx=existing_tx
        ):
            return err
        # Safe retry: check if already registered on-chain
        existing = self.get_claim(claim_id)
        if existing and existing.get("status", 0) != 0:
            if db is not None and existing_tx is not None:
                existing_tx.status = "CONFIRMED"
                existing_tx.error_message = "Confirmed by on-chain state check"
                db.commit()
            return {
                "tx_hash": existing_tx.tx_hash if existing_tx else None,
                "status": "CONFIRMED",
                "error_message": "Confirmed by on-chain state check",
                "already_on_chain": True,
            }
        priv_key = self.hospital_keys.get(hospital_id) or settings.ADMIN_PRIVATE_KEY
        claim_bytes = self._hex_to_bytes32(to_bytes32(claim_id))
        fp_bytes = self._hex_to_bytes32(fingerprint)
        func = self.contract.functions.registerClaim(
            claim_bytes, int(package_code), int(amount_pkr), fp_bytes
        )
        return tx_manager.execute_tx(
            self.w3,
            func,
            priv_key,
            "registerClaim",
            claim_id=claim_id,
            db=db,
            existing_tx=existing_tx,
        )

    def record_analysis(
        self,
        claim_id: str,
        risk_score: int,
        analysis_hash: str,
        db: Optional[Session] = None,
        existing_tx: Optional[BlockchainTransaction] = None,
    ) -> Dict[str, Any]:
        if err := self._require_contract(
            "recordAnalysis", claim_id=claim_id, db=db, existing_tx=existing_tx
        ):
            return err
        claim_bytes = self._hex_to_bytes32(to_bytes32(claim_id))
        hash_bytes = self._hex_to_bytes32(analysis_hash)
        func = self.contract.functions.recordAnalysis(claim_bytes, int(risk_score), hash_bytes)
        return tx_manager.execute_tx(
            self.w3,
            func,
            settings.AGENT_PRIVATE_KEY,
            "recordAnalysis",
            claim_id=claim_id,
            db=db,
            existing_tx=existing_tx,
        )

    def record_patient_response(
        self,
        claim_id: str,
        confirmed: bool,
        db: Optional[Session] = None,
        existing_tx: Optional[BlockchainTransaction] = None,
    ) -> Dict[str, Any]:
        if err := self._require_contract(
            "recordPatientResponse", claim_id=claim_id, db=db, existing_tx=existing_tx
        ):
            return err
        claim_bytes = self._hex_to_bytes32(to_bytes32(claim_id))
        func = self.contract.functions.recordPatientResponse(claim_bytes, bool(confirmed))
        return tx_manager.execute_tx(
            self.w3,
            func,
            settings.RELAYER_PRIVATE_KEY,
            "recordPatientResponse",
            claim_id=claim_id,
            db=db,
            existing_tx=existing_tx,
        )

    def record_decision(
        self,
        claim_id: str,
        decision: int,
        reason_hash: str,
        db: Optional[Session] = None,
        existing_tx: Optional[BlockchainTransaction] = None,
    ) -> Dict[str, Any]:
        if err := self._require_contract(
            "recordDecision", claim_id=claim_id, db=db, existing_tx=existing_tx
        ):
            return err
        claim_bytes = self._hex_to_bytes32(to_bytes32(claim_id))
        reason_bytes = self._hex_to_bytes32(reason_hash)
        func = self.contract.functions.recordDecision(claim_bytes, int(decision), reason_bytes)
        return tx_manager.execute_tx(
            self.w3,
            func,
            settings.AUDITOR_PRIVATE_KEY,
            "recordDecision",
            claim_id=claim_id,
            db=db,
            existing_tx=existing_tx,
        )

    def verify_claim(self, claim_id: str, fingerprint: str) -> Optional[bool]:
        if not self.contract or not self.is_connected():
            return None
        try:
            claim_bytes = self._hex_to_bytes32(to_bytes32(claim_id))
            fp_bytes = self._hex_to_bytes32(fingerprint)
            return bool(self.contract.functions.verifyClaim(claim_bytes, fp_bytes).call())
        except Exception:
            return None

    def get_claim(self, claim_id: str) -> Optional[Dict[str, Any]]:
        if not self.contract or not self.is_connected():
            return None
        try:
            claim_bytes = self._hex_to_bytes32(to_bytes32(claim_id))
            data = self.contract.functions.getClaim(claim_bytes).call()
            return {
                "hospital": data[0],
                "package_code": int(data[1]),
                "registered_at": int(data[2]),
                "amount_pkr": int(data[3]),
                "fingerprint": "0x" + data[4].hex(),
                "analysis_hash": "0x" + data[5].hex(),
                "status": int(data[6]),
                "risk_score": int(data[7]),
                "patient_confirmed": int(data[8]),
                "updated_at": int(data[9]),
            }
        except Exception:
            return None

    def get_status_events(self, claim_id: str) -> List[Dict[str, Any]]:
        if not self.contract or not self.is_connected():
            return []
        try:
            claim_bytes = self._hex_to_bytes32(to_bytes32(claim_id))
            logs = self.contract.events.StatusChanged().get_logs(
                from_block=0,
                argument_filters={"claimId": claim_bytes},
            )
            return [
                {
                    "claim_id": claim_id,
                    "from_status": int(ev["args"]["fromStatus"]),
                    "to_status": int(ev["args"]["toStatus"]),
                    "block_number": int(ev["blockNumber"]),
                    "tx_hash": ev["transactionHash"].hex(),
                }
                for ev in logs
            ]
        except Exception:
            return []


def retry_pending_or_failed_transactions(db: Session, max_retries: int = 3) -> int:
    """Safely retry FAILED/PENDING registerClaim transactions up to max_retries."""
    candidates = (
        db.query(BlockchainTransaction)
        .filter(
            BlockchainTransaction.status.in_(["PENDING", "FAILED"]),
            BlockchainTransaction.retry_count < max_retries,
            BlockchainTransaction.method == "registerClaim",
        )
        .all()
    )
    retried = 0
    for tx in candidates:
        if not tx.claim_id:
            continue
        claim = db.query(Claim).filter(Claim.claim_id == tx.claim_id).first()
        if not claim:
            continue
        tx.retry_count += 1
        db.commit()
        chain_client.register_claim(
            claim_id=claim.claim_id,
            package_code=claim.package_code,
            amount_pkr=claim.claim_amount_pkr,
            fingerprint=claim.fingerprint,
            hospital_id=claim.hospital_id,
            db=db,
            existing_tx=tx,
        )
        retried += 1
    return retried


chain_client = ChainClient()
