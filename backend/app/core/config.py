import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Dict

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "SehatChain AI"
    API_PREFIX: str = "/api"
    ENV: str = "development"

    # Execution & Profile Switches
    WORKFLOW_ENGINE: str = "langgraph"  # langgraph | simple
    CHAIN_PROFILE: str = "local"  # local | fuji
    DEMO_MODE: bool = False
    MAX_REQUEST_BYTES: int = 2 * 1024 * 1024  # 2 MB

    # Database
    DATABASE_URL: str = "sqlite:///./sehatchain.db"

    # Required Secrets (fail fast if missing or empty)
    JWT_SECRET: str = Field(..., min_length=16)
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    PATIENT_REF_SECRET: str = Field(..., min_length=16)

    # AI / LLM
    GROQ_API_KEY: str = ""

    # Blockchain (Local Hardhat or Avalanche Fuji)
    RPC_URL: str = "http://127.0.0.1:8545"
    CHAIN_ID: int = 31337
    CONTRACT_ADDRESS: str = ""
    ABI_PATH: str = "../blockchain/abi/SehatChainRegistry.json"

    # Role Private Keys
    ADMIN_PRIVATE_KEY: str = ""
    AGENT_PRIVATE_KEY: str = ""
    RELAYER_PRIVATE_KEY: str = ""
    AUDITOR_PRIVATE_KEY: str = ""
    HOSPITAL_KEYS_JSON: str = "./hospital_keys.json"

    # CORS
    FRONTEND_ORIGIN: str = "http://localhost:3000"

    # Demo Seed Passwords
    DEMO_ADMIN_PASSWORD: str = "Admin@2026!"
    DEMO_AUDITOR_PASSWORD: str = "Auditor@2026!"
    DEMO_HOSPITAL_PASSWORD: str = "Hospital@2026!"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    @field_validator("JWT_SECRET", "PATIENT_REF_SECRET")
    @classmethod
    def must_not_be_placeholder(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("Required secret must not be empty")
        return v

    @property
    def explorer_base_url(self) -> str:
        if self.CHAIN_PROFILE.lower() == "fuji" or self.CHAIN_ID == 43113:
            return "https://testnet.snowtrace.io"
        return ""

    def tx_explorer_url(self, tx_hash: str | None) -> str | None:
        if not tx_hash or not self.explorer_base_url:
            return None
        return f"{self.explorer_base_url}/tx/{tx_hash}"

    def load_deployment_manifest(self) -> Dict:
        profile = "localhost" if self.CHAIN_PROFILE.lower() == "local" else self.CHAIN_PROFILE.lower()
        candidates = [
            Path(__file__).resolve().parents[3] / "blockchain" / "deployments" / f"{profile}.json",
            Path(f"../blockchain/deployments/{profile}.json"),
        ]
        for p in candidates:
            if p.exists():
                try:
                    with open(p, "r", encoding="utf-8") as f:
                        return json.load(f)
                except Exception:
                    pass
        return {}

    def load_hospital_keys(self) -> Dict[str, str]:
        if not self.HOSPITAL_KEYS_JSON or not os.path.exists(self.HOSPITAL_KEYS_JSON):
            return {}
        with open(self.HOSPITAL_KEYS_JSON, "r", encoding="utf-8") as f:
            data = json.load(f)
        return {str(k): str(v) for k, v in data.items()}


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if s.CHAIN_PROFILE.lower() == "fuji":
        if s.RPC_URL == "http://127.0.0.1:8545":
            s.RPC_URL = "https://api.avax-test.network/ext/bc/C/rpc"
        if s.CHAIN_ID == 31337:
            s.CHAIN_ID = 43113
    if not s.CONTRACT_ADDRESS:
        manifest = s.load_deployment_manifest()
        if manifest.get("address"):
            s.CONTRACT_ADDRESS = manifest["address"]
    return s


settings = get_settings()
