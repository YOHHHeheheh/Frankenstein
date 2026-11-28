"""
blockchain.py – Production-safe helpers for the FrankensteinRegistry
smart contract on Polygon Amoy.

Functions
---------
register_hash(sha256_hash, phash, issuer_name) -> dict
verify_hash(sha256_hash) -> dict
get_all_registered_records() -> list
health_check() -> dict
"""

import json, os
from pathlib import Path

from dotenv import load_dotenv
from web3 import Web3
try:
    from web3.middleware import ExtraDataToPOAMiddleware as _POA_MIDDLEWARE
except ImportError:
    from web3.middleware import geth_poa_middleware as _POA_MIDDLEWARE

# ── Load config ──────────────────────────────────────────────────────
_env_path = Path(__file__).resolve().parent / "backend" / ".env"
load_dotenv(dotenv_path=_env_path)

RPC_URL = os.getenv("RPC_URL")
CONTRACT_ADDRESS = os.getenv("CONTRACT_ADDRESS")
PRIVATE_KEY = os.getenv("PRIVATE_KEY")

# ── Initialise web3 + contract (module-level singletons) ─────────────
_w3 = Web3(Web3.HTTPProvider(RPC_URL, request_kwargs={"timeout": 30}))
_w3.middleware_onion.inject(_POA_MIDDLEWARE, layer=0)

_abi_path = Path(__file__).resolve().parent / "abi.json"
with open(_abi_path) as _f:
    _abi = json.load(_f)

_contract = _w3.eth.contract(
    address=Web3.to_checksum_address(CONTRACT_ADDRESS),
    abi=_abi,
)

_account = _w3.eth.account.from_key(PRIVATE_KEY)

# Safety buffer multiplier for gas fees (20 %)
_GAS_BUFFER = 1.20


# ── Helpers ──────────────────────────────────────────────────────────
def _eip1559_fees() -> tuple[int, int]:
    """Return (maxFeePerGas, maxPriorityFeePerGas) with a 20 % buffer."""
    try:
        base_fee = _w3.eth.get_block("latest")["baseFeePerGas"]
    except (KeyError, AttributeError):
        base_fee = _w3.to_wei(30, "gwei")

    try:
        priority_floor = max(_w3.eth.max_priority_fee, _w3.to_wei(30, "gwei"))
    except Exception:
        priority_floor = _w3.to_wei(30, "gwei")

    max_priority = int(priority_floor * _GAS_BUFFER)
    max_fee = int((base_fee * 2 + max_priority) * _GAS_BUFFER)
    return max_fee, max_priority


# ── Public API ───────────────────────────────────────────────────────
def verify_hash(sha256_hash: str) -> dict:
    """Check whether a sha256 hash is already registered on-chain."""
    try:
        exists, phash, issuer, registrant, ts = (
            _contract.functions.verifyBySha256(sha256_hash).call()
        )
        return {
            "exists": exists,
            "phash": phash,
            "issuerName": issuer,
            "registeredBy": registrant,
            "timestamp": ts,
        }
    except Exception as e:
        return {"status": "ERROR", "message": str(e)}


def register_hash(sha256_hash: str, phash: str, issuer_name: str) -> dict:
    """
    Register a media record on-chain.

    Production-safety features
    --------------------------
    • Duplicate-check: calls verify_hash() first; skips the tx if already
      registered.
    • Pending nonce: uses 'pending' so back-to-back calls don't collide.
    • 20 % gas-fee buffer: prevents "replacement transaction underpriced".
    • Full error wrapping: any RPC / web3 exception is returned as a clean
      dict instead of an uncaught traceback.
    """
    # ── 1. Duplicate guard ────────────────────────────────────────────
    try:
        existing = verify_hash(sha256_hash)
        if existing.get("exists"):
            return {
                "status": "ALREADY_REGISTERED",
                "existing_record": existing,
            }
    except Exception as e:
        return {"status": "ERROR", "message": f"Duplicate-check failed: {e}"}

    # ── 2. Build, sign & send ─────────────────────────────────────────
    try:
        nonce = _w3.eth.get_transaction_count(_account.address, "pending")
        max_fee, max_priority = _eip1559_fees()

        fn = _contract.functions.registerMedia(sha256_hash, phash, issuer_name)
        try:
            estimated_gas = fn.estimate_gas({"from": _account.address})
            gas_limit = max(int(estimated_gas * _GAS_BUFFER), 300_000)
        except Exception:
            gas_limit = 500_000

        tx = fn.build_transaction(
            {
                "from": _account.address,
                "nonce": nonce,
                "gas": gas_limit,
                "maxFeePerGas": max_fee,
                "maxPriorityFeePerGas": max_priority,
                "chainId": _w3.eth.chain_id,
                "type": 2,
            }
        )

        signed = _account.sign_transaction(tx)
        raw = getattr(signed, "raw_transaction", None) or signed.rawTransaction
        tx_hash = _w3.eth.send_raw_transaction(raw)

        receipt = _w3.eth.wait_for_transaction_receipt(tx_hash, timeout=120)

        scan_url = f"https://amoy.polygonscan.com/tx/{tx_hash.hex()}"

        return {
            "status": "SUCCESS" if receipt.status == 1 else "REVERTED",
            "tx_hash": tx_hash.hex(),
            "block": receipt.blockNumber,
            "gas_used": receipt.gasUsed,
            "polygonscan": scan_url,
        }

    except Exception as e:
        return {"status": "ERROR", "message": str(e)}


def get_all_registered_records() -> list:
    """Fetch all on-chain media records (including pHashes) for mutated-file detection."""
    try:
        raw_records = _contract.functions.getAllRecords().call()
        return [
            {
                "sha256Hash": rec[0],
                "phash": rec[1],
                "issuerName": rec[2],
                "registeredBy": rec[3],
                "timestamp": rec[4],
                "exists": rec[5],
            }
            for rec in raw_records
        ]
    except Exception:
        return []


def health_check() -> dict:
    """Quick liveness probe: RPC reachability, latest block, contract addr."""
    try:
        chain_id = _w3.eth.chain_id
        latest = _w3.eth.block_number
        return {
            "connected": True,
            "chain_id": chain_id,
            "latest_block": latest,
            "contract_address": CONTRACT_ADDRESS,
        }
    except Exception as e:
        return {
            "connected": False,
            "latest_block": None,
            "contract_address": CONTRACT_ADDRESS,
            "error": str(e),
        }

