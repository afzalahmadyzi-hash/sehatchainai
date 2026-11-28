import pytest

from app.blockchain.client import chain_client


@pytest.mark.integration
def test_hardhat_live_node_health():
    """Requires a running local Hardhat node and deployed SehatChainRegistry."""
    if not chain_client.is_connected() or not chain_client.contract:
        pytest.skip("Local Hardhat node or CONTRACT_ADDRESS not available")
    health = chain_client.health_check()
    assert health["rpc_connected"] is True
    assert health["contract_deployed"] is True
