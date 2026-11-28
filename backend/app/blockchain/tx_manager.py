import threading
import time
from typing import Any, Dict, Optional, Tuple

from sqlalchemy.orm import Session
from web3 import Web3
from web3.exceptions import ContractCustomError, ContractLogicError

from app.core.config import settings
from app.core.logging import logger
from app.models.entities import BlockchainTransaction

# Mapping from Solidity custom error names (from SehatChainRegistry.json) to API error codes
SOLIDITY_ERROR_MAP: Dict[str, str] = {
    "AmountAboveRate": "AMOUNT_ABOVE_RATE",
    "ClaimExists": "CLAIM_EXISTS",
    "ClaimNotFound": "CLAIM_NOT_FOUND",
    "HospitalNotRegistered": "HOSPITAL_NOT_REGISTERED",
    "InvalidDecision": "INVALID_DECISION",
    "InvalidTransition": "INVALID_TRANSITION",
    "UnknownPackage": "PACKAGE_NOT_FOUND",
    "ZeroValue": "VALIDATION_ERROR",
    "AccessControlUnauthorizedAccount": "FORBIDDEN",
}


class TransactionManager:
    """Thread-safe per-wallet nonce lock, EIP-1559 fees, +20% gas buffer, and safe retries."""

    def __init__(self) -> None:
        self._nonce_locks: Dict[str, threading.Lock] = {}
        self._locks_guard = threading.Lock()
        self._local_nonces: Dict[str, int] = {}

    def _get_lock(self, address: str) -> threading.Lock:
        norm = address.lower()
        with self._locks_guard:
            if norm not in self._nonce_locks:
                self._nonce_locks[norm] = threading.Lock()
            return self._nonce_locks[norm]

    @staticmethod
    def map_revert_error(exc: Exception) -> Tuple[str, str]:
        msg = str(exc)
        for sol_name, api_code in SOLIDITY_ERROR_MAP.items():
            if sol_name in msg:
                return api_code, f"On-chain revert ({sol_name}): {msg}"
        return "CHAIN_REVERTED", f"On-chain transaction reverted: {msg}"

    @staticmethod
    def _build_fee_params(w3: Web3, bump_factor: float = 1.0) -> Dict[str, Any]:
        try:
            latest = w3.eth.get_block("latest")
            base_fee = latest.get("baseFeePerGas")
            if base_fee is not None:
                try:
                    priority = int(w3.eth.max_priority_fee * bump_factor)
                except Exception:
                    priority = int(w3.to_wei(1.5, "gwei") * bump_factor)
                max_fee = int(base_fee * 2 * bump_factor) + priority
                return {
                    "maxFeePerGas": max_fee,
                    "maxPriorityFeePerGas": priority,
                }
        except Exception:
            pass
        try:
            return {"gasPrice": int(w3.eth.gas_price * bump_factor)}
        except Exception:
            return {}

    def execute_tx(
        self,
        w3: Web3,
        func_call: Any,
        private_key: str,
        method_name: str,
        claim_id: Optional[str] = None,
        db: Optional[Session] = None,
        timeout_seconds: int = 60,
        existing_tx: Optional[BlockchainTransaction] = None,
    ) -> Dict[str, Any]:
        """
        Sign, broadcast, and wait for receipt (timeout 60s).
        Handles EIP-1559 fees, nonce-too-low / underpriced replacement, and DB tx persistence.
        Never marks CONFIRMED unless receipt.status == 1.
        """
        tx_record = existing_tx
        if db is not None and tx_record is None:
            tx_record = BlockchainTransaction(
                claim_id=claim_id,
                status="PENDING",
                method=method_name,
            )
            db.add(tx_record)
            db.commit()
            db.refresh(tx_record)

        def _finalize(
            status_val: str,
            tx_hash: Optional[str] = None,
            block_num: Optional[int] = None,
            gas_used: Optional[int] = None,
            error_msg: Optional[str] = None,
            error_code: Optional[str] = None,
        ) -> Dict[str, Any]:
            if db is not None and tx_record is not None:
                tx_record.status = status_val
                if tx_hash:
                    tx_record.tx_hash = tx_hash
                tx_record.block_number = block_num
                tx_record.gas_used = gas_used
                tx_record.error_message = error_msg
                db.commit()
            return {
                "tx_id": tx_record.id if tx_record else None,
                "tx_hash": tx_hash,
                "status": status_val,
                "block_number": block_num,
                "gas_used": gas_used,
                "error_message": error_msg,
                "error_code": error_code,
            }

        if not private_key:
            return _finalize(
                "FAILED", error_msg="Signing private key not configured", error_code="FORBIDDEN"
            )

        try:
            if not w3.is_connected():
                return _finalize(
                    "FAILED",
                    error_msg="Blockchain RPC node unreachable",
                    error_code="CHAIN_UNAVAILABLE",
                )
        except Exception as exc:
            return _finalize(
                "FAILED",
                error_msg=f"Blockchain RPC check failed: {exc}",
                error_code="CHAIN_UNAVAILABLE",
            )

        try:
            account = w3.eth.account.from_key(private_key)
        except Exception as exc:
            return _finalize(
                "FAILED", error_msg=f"Invalid private key: {exc}", error_code="INTERNAL_ERROR"
            )

        lock = self._get_lock(account.address)
        with lock:
            bump = 1.0
            for attempt in range(2):
                try:
                    chain_nonce = w3.eth.get_transaction_count(account.address, "pending")
                    cached = self._local_nonces.get(account.address.lower(), 0)
                    nonce = chain_nonce if attempt > 0 else max(chain_nonce, cached)

                    tx_params: Dict[str, Any] = {
                        "from": account.address,
                        "nonce": nonce,
                        "chainId": settings.CHAIN_ID,
                        **self._build_fee_params(w3, bump_factor=bump),
                    }

                    built_tx = func_call.build_transaction(tx_params)
                    estimated_gas = w3.eth.estimate_gas(built_tx)
                    built_tx["gas"] = int(estimated_gas * 1.20)

                    signed_tx = w3.eth.account.sign_transaction(built_tx, private_key=private_key)
                    raw_tx = getattr(signed_tx, "raw_transaction", None) or getattr(
                        signed_tx, "rawTransaction", None
                    )
                    tx_hash_bytes = w3.eth.send_raw_transaction(raw_tx)
                    tx_hash_hex = w3.to_hex(tx_hash_bytes)
                    self._local_nonces[account.address.lower()] = nonce + 1

                    if db is not None and tx_record is not None:
                        tx_record.tx_hash = tx_hash_hex
                        db.commit()

                    receipt = w3.eth.wait_for_transaction_receipt(
                        tx_hash_bytes, timeout=timeout_seconds
                    )
                    if receipt.status == 1:
                        logger.info(
                            "chain_tx_confirmed method=%s tx=%s", method_name, tx_hash_hex
                        )
                        return _finalize(
                            "CONFIRMED",
                            tx_hash=tx_hash_hex,
                            block_num=int(receipt.blockNumber),
                            gas_used=int(receipt.gasUsed),
                        )
                    return _finalize(
                        "FAILED",
                        tx_hash=tx_hash_hex,
                        block_num=int(receipt.blockNumber),
                        gas_used=int(receipt.gasUsed),
                        error_msg="Transaction reverted on-chain (receipt status 0)",
                        error_code="CHAIN_REVERTED",
                    )
                except (ContractCustomError, ContractLogicError) as exc:
                    err_code, err_msg = self.map_revert_error(exc)
                    logger.warning("chain_tx_reverted method=%s code=%s", method_name, err_code)
                    return _finalize("FAILED", error_msg=err_msg, error_code=err_code)
                except TimeoutError:
                    return _finalize(
                        "PENDING",
                        error_msg="Transaction receipt wait timed out (60s)",
                        error_code="CHAIN_UNAVAILABLE",
                    )
                except Exception as exc:
                    msg_lower = str(exc).lower()
                    if attempt == 0 and (
                        "nonce too low" in msg_lower or "replacement transaction underpriced" in msg_lower
                    ):
                        bump = 1.15
                        time.sleep(0.2)
                        continue
                    err_code, err_msg = self.map_revert_error(exc)
                    if "connection" in msg_lower or "timeout" in msg_lower:
                        err_code = "CHAIN_UNAVAILABLE"
                    logger.warning(
                        "chain_tx_failed method=%s err=%s", method_name, type(exc).__name__
                    )
                    return _finalize("FAILED", error_msg=err_msg, error_code=err_code)

        return _finalize("FAILED", error_msg="Transaction retry exhausted", error_code="CHAIN_UNAVAILABLE")


tx_manager = TransactionManager()
