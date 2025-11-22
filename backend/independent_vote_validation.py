import base64
import json
import os
from dotenv import load_dotenv
from web3 import Web3
from cryptography.hazmat.primitives import serialization, hashes
from cryptography.hazmat.primitives.asymmetric import padding


# ============================================================
# LOAD CONFIG
# ============================================================

load_dotenv()

SEPOLIA_RPC = os.getenv("SEPOLIA_RPC")
CONTRACT_ADDRESS = os.getenv("CONTRACT_ADDRESS")
DEPLOY_BLOCK = int(os.getenv("DEPLOY_BLOCK", "0"))  # MUST BE SET IN YOUR .env

if not SEPOLIA_RPC or not CONTRACT_ADDRESS:
    raise SystemExit("Missing SEPOLIA_RPC or CONTRACT_ADDRESS in .env")


# Load ABI for indexed-hash version
try:
    with open("VoteLedger_abi.json") as f:
        ABI = json.load(f)
except Exception:
    raise SystemExit("Missing VoteLedger_abi.json — recompile your contract.")


# ============================================================
# CRYPTO HELPERS
# ============================================================

def ensure_0x(h: str) -> str:
    if not h.startswith("0x"):
        return "0x" + h
    return h


def load_public_key_pem_from_b64(b64_str: str) -> bytes:
    try:
        pem = base64.b64decode(b64_str)
        serialization.load_pem_public_key(pem)
        return pem
    except Exception:
        raise SystemExit("Invalid base64 or invalid PEM public key.")


def verify_rsa(public_pem: bytes, message: str, signature_b64: str) -> bool:
    try:
        pub = serialization.load_pem_public_key(public_pem)
        sig = base64.b64decode(signature_b64)
        pub.verify(
            sig,
            message.encode("utf-8"),
            padding.PKCS1v15(),
            hashes.SHA256()
        )
        return True
    except Exception:
        return False


# ============================================================
# CHAIN SETUP
# ============================================================

w3 = Web3(Web3.HTTPProvider(SEPOLIA_RPC))
if not w3.is_connected():
    raise SystemExit("Cannot connect to RPC.")

contract = w3.eth.contract(
    address=Web3.to_checksum_address(CONTRACT_ADDRESS),
    abi=ABI
)


# ============================================================
# EVENT SIGNATURE + TOPICS
# ============================================================

EVENT_SIG = "VoteRecorded(uint256,bytes32,string,string,string,uint256)"
TOPIC0 = ensure_0x(Web3.keccak(text=EVENT_SIG).hex())


def public_key_hash_on_chain(pubkey_b64: str) -> str:
    """
    Contract emits:
       publicKeyHash = keccak256(bytes(publicKeyString))
    We replicate exactly.
    """
    return ensure_0x(Web3.keccak(text=pubkey_b64).hex())


# ============================================================
# MAIN LOG QUERY (BATCHED)
# ============================================================

def fetch_votes_for_key(pubkey_b64: str):
    key_hash_topic = public_key_hash_on_chain(pubkey_b64)

    BATCH = 50_000
    latest = w3.eth.block_number
    votes = []

    # START THE SCAN FROM CONTRACT DEPLOY BLOCK (IMPORTANT!)
    start_block = DEPLOY_BLOCK
    if start_block == 0:
        print("[WARN] DEPLOY_BLOCK missing. Scanning from block 0 (slow).")

    print(f"[i] Scanning from block {start_block} to {latest}")

    while start_block <= latest:
        end_block = min(start_block + BATCH, latest)

        try:
            logs = w3.eth.get_logs({
                "fromBlock": start_block,
                "toBlock": end_block,
                "address": Web3.to_checksum_address(CONTRACT_ADDRESS),
                "topics": [TOPIC0, key_hash_topic]
            })
        except Exception as e:
            print(f"[WARN] Failed logs for {start_block}-{end_block}: {e}")
            start_block = end_block + 1
            continue

        for log in logs:
            decoded = contract.events.VoteRecorded().process_log(log)
            args = decoded["args"]
            votes.append({
                "index": args["index"],
                "publicKeyHash": key_hash_topic,
                "publicKey": args["publicKey"],
                "message": args["message"],
                "signature": args["signature"],
                "timestamp": args["timestamp"],
                "tx_hash": log["transactionHash"].hex(),
                "block": log["blockNumber"]
            })

        start_block = end_block + 1

    return votes


# ============================================================
# MAIN ENTRY
# ============================================================

if __name__ == "__main__":
    import sys

    if len(sys.argv) != 2:
        print("Usage:")
        print("   python3 verifier.py <public_key_b64>")
        sys.exit(1)

    pubkey_b64 = sys.argv[1].strip()
    public_pem = load_public_key_pem_from_b64(pubkey_b64)

    print("[+] Loaded public key (b64).")
    print("[+] Querying blockchain using indexed publicKeyHash...\n")

    votes = fetch_votes_for_key(pubkey_b64)

    if not votes:
        print("[✗] No votes found for this public key.")
        sys.exit(0)

    print(f"[✓] Found {len(votes)} on-chain vote(s).\n")

    for v in votes:
        print("------------------------------------------------------------")
        print(f" Index       : {v['index']}")
        print(f" Block       : {v['block']}")
        print(f" Tx Hash     : {v['tx_hash']}")
        print(f" Timestamp   : {v['timestamp']}")
        print(f" Message     : {v['message']}")
        print(f" Signature   : {v['signature'][:60]}...")

        ok = verify_rsa(public_pem, v["message"], v["signature"])
        print(f" RSA Verify  : {'OK' if ok else 'FAILED'}")
        print("------------------------------------------------------------\n")

    print("[✓] Verification complete.")
