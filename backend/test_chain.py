"""
test_chain.py – End-to-end smoke test for blockchain.py
Exercises: health_check ➜ register_hash ➜ verify_hash ➜ duplicate guard ➜ get_all_registered_records
"""

import uuid
import os
import pytest

if not os.getenv("CONTRACT_ADDRESS"):
    pytest.skip("Chain config not set, skipping chain tests", allow_module_level=True)
if not os.getenv("PRIVATE_KEY"):
    pytest.skip("Blockchain credentials not set", allow_module_level=True)
if not os.getenv("RPC_URL"):
    pytest.skip("RPC URL credentials not set", allow_module_level=True)
if not os.getenv("CACHE_TTL_SECONDS"):
    pytest.skip("TTL Second credentials not set", allow_module_level=True)
from blockchain import (
    get_all_registered_records,
    health_check,
    register_hash,
    verify_hash,
)

# ── 1. Health check ──────────────────────────────────────────────────
print("=" * 60)
print("1️⃣  Health check")
hc = health_check()
print(f"   connected      : {hc.get('connected')}")
print(f"   chain_id       : {hc.get('chain_id')}")
print(f"   latest_block   : {hc.get('latest_block')}")
print(f"   contract       : {hc.get('contract_address')}")
assert hc["connected"], "RPC not reachable!"
print("   ✅ PASS\n")

# ── 2. Register a fresh hash ─────────────────────────────────────────
dummy_sha256 = "test_" + uuid.uuid4().hex[:16]
dummy_phash  = "phash_" + uuid.uuid4().hex[:8]
issuer       = "DevNexus_TestRunner"

print("2️⃣  Register new hash")
print(f"   sha256Hash : {dummy_sha256}")
result = register_hash(dummy_sha256, dummy_phash, issuer)
print(f"   status     : {result['status']}")
assert result["status"] == "SUCCESS", f"Registration failed: {result}"
print(f"   tx_hash    : {result['tx_hash']}")
print(f"   block      : {result['block']}")
print(f"   gas_used   : {result['gas_used']}")
print(f"   🔗 {result['polygonscan']}")
print("   ✅ PASS\n")

# ── 3. Verify the hash we just registered ────────────────────────────
print("3️⃣  Verify hash on-chain")
v = verify_hash(dummy_sha256)
print(f"   exists     : {v['exists']}")
assert v["exists"] is True, f"Verification failed: {v}"
print(f"   issuerName : {v['issuerName']}")
print("   ✅ PASS\n")

# ── 4. Duplicate guard ───────────────────────────────────────────────
print("4️⃣  Duplicate-registration guard")
dup = register_hash(dummy_sha256, dummy_phash, issuer)
print(f"   status     : {dup['status']}")
assert dup["status"] == "ALREADY_REGISTERED", f"Duplicate guard failed: {dup}"
print("   ✅ PASS\n")

# ── 5. Fetch all registered records ──────────────────────────────────
print("5️⃣  Fetch all registered records")
records = get_all_registered_records()
print(f"   total      : {len(records)}")
assert isinstance(records, list) and any(
    r.get("sha256Hash") == dummy_sha256 and r.get("phash") == dummy_phash
    for r in records
), "Newly registered record not found in get_all_registered_records()!"
print("   ✅ PASS\n")

print("=" * 60)
print("🎉  All tests passed!")
