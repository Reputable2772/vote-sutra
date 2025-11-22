"""
Unified vote verifier — privacy-safe version (no key output).

Usage:
    python3 verify_vote_full.py private.pem

Reads:
    BACKEND_URL
    SEPOLIA_RPC
    CONTRACT_ADDRESS
from .env
"""

import argparse
import base64
import os
import sys

from dotenv import load_dotenv
import requests
from web3 import Web3
from cryptography.hazmat.primitives import serialization, hashes
from cryptography.hazmat.primitives.asymmetric import padding


# -----------------------------
# Load environment
# -----------------------------
load_dotenv()

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000")
SEPOLIA_RPC = os.getenv("SEPOLIA_RPC", "https://ethereum-sepolia-rpc.publicnode.com")
CONTRACT_ADDRESS = os.getenv("CONTRACT_ADDRESS", "")

CONTRACT_ABI = [
    {
        "inputs": [
            {"internalType": "string", "name": "publicKey", "type": "string"},
            {"internalType": "string", "name": "message", "type": "string"},
            {"internalType": "string", "name": "signature", "type": "string"},
        ],
        "name": "appendVote",
        "outputs": [
            {"internalType": "uint256", "name": "", "type": "uint256"},
        ],
        "stateMutability": "nonpayable",
        "type": "function",
    }
]


# -----------------------------
# Crypto helpers
# -----------------------------
def load_private_key(path: str):
    with open(path, "rb") as f:
        return serialization.load_pem_private_key(f.read(), password=None)


def derive_canonical_public_pem(private_key) -> bytes:
    """
    Export public key in canonical format — matches backend canonicalization.
    """
    return private_key.public_key().public_bytes(
        serialization.Encoding.PEM,
        serialization.PublicFormat.SubjectPublicKeyInfo,
    )


def pem_to_b64(pem_bytes: bytes) -> str:
    """Base64-encode canonical PEM for backend query."""
    return base64.b64encode(pem_bytes).decode().strip()


def verify_rsa(public_pem: bytes, message: str, signature_b64: str) -> bool:
    try:
        pub = serialization.load_pem_public_key(public_pem)
        sig = base64.b64decode(signature_b64)
        pub.verify(
            sig,
            message.encode("utf-8"),
            padding.PKCS1v15(),
            hashes.SHA256(),
        )
        return True
    except Exception:
        return False


# -----------------------------
# Backend
# -----------------------------
def fetch_ledger(public_key_b64: str):
    url = BACKEND_URL.rstrip("/") + "/ledger/by-public-key"
    res = requests.get(url, params={"public_key_b64": public_key_b64})
    if res.status_code != 200:
        print("[!] Backend error:", res.text)
        return None
    return res.json()


# -----------------------------
# Blockchain
# -----------------------------
def init_web3():
    if not CONTRACT_ADDRESS:
        print("[!] No CONTRACT_ADDRESS set — skipping blockchain verification.\n")
        return None, None

    w3 = Web3(Web3.HTTPProvider(SEPOLIA_RPC))
    if not w3.is_connected():
        print("[!] Could not connect to RPC — skipping blockchain verification.\n")
        return None, None

    contract = w3.eth.contract(
        address=Web3.to_checksum_address(CONTRACT_ADDRESS),
        abi=CONTRACT_ABI,
    )
    return w3, contract


def decode_tx(w3, contract, tx_hash: str):
    try:
        tx = w3.eth.get_transaction(tx_hash)
        func, args = contract.decode_function_input(tx["input"])
        if func.fn_name != "appendVote":
            return None
        return args["publicKey"], args["message"], args["signature"]
    except Exception:
        return None


# -----------------------------
# Main
# -----------------------------
def main():
    parser = argparse.ArgumentParser(description="Unified vote verifier")
    parser.add_argument("private_key_file", help="Path to private key PEM (never shown)")
    args = parser.parse_args()

    # Load key (never printed)
    priv = load_private_key(args.private_key_file)

    # Derive canonical PEM → base64 (never printed)
    pub_pem = derive_canonical_public_pem(priv)
    pub_b64 = pem_to_b64(pub_pem)

    print("[+] Loaded private key (hidden)")
    print("[+] Derived public key (hidden)")
    print("[+] Using backend:", BACKEND_URL)
    print()

    # --- Backend lookup ---
    ledger = fetch_ledger(pub_b64)

    if ledger is None:
        print("[!] Cannot contact backend.")
        sys.exit(1)

    if not ledger:
        print("[✗] No votes found in backend ledger.")
        sys.exit(0)

    print(f"[✓] Found {len(ledger)} ledger entr(y/ies). Verifying...\n")

    # --- Blockchain initialization ---
    w3, contract = init_web3()

    for entry in ledger:
        print("------------------------------------------------------------")
        print(f"Ledger ID   : {entry['id']}")
        print(f"Key Hash    : {entry['key_hash']}")
        print(f"Message     : {entry['message']}")
        print(f"Signature   : {entry['signature'][:60]}...")  # truncated
        print(f"Timestamp   : {entry['timestamp']}")
        print(f"TX Hash     : {entry['tx_hash']}")

        # Local verification
        ok_local = verify_rsa(pub_pem, entry["message"], entry["signature"])
        print("\n  Local RSA verification:", "OK" if ok_local else "FAILED")

        # Blockchain verification optional
        if w3 and contract:
            decoded = decode_tx(w3, contract, entry["tx_hash"])
            if not decoded:
                print("  Chain decode: FAILED")
                continue

            oc_pub_b64, oc_msg, oc_sig_b64 = decoded

            print("  Chain message match   :", "YES" if oc_msg == entry["message"] else "NO")
            print("  Chain signature match :", "YES" if oc_sig_b64 == entry["signature"] else "NO")

            # Chain signature verification
            try:
                oc_pem = base64.b64decode(oc_pub_b64)
                ok_chain = verify_rsa(oc_pem, oc_msg, oc_sig_b64)
                print("  Chain RSA verify      :", "OK" if ok_chain else "FAILED")
            except Exception:
                print("  Chain RSA verify      : ERROR")

        print("------------------------------------------------------------\n")

    print("[✓] Verification complete.\n")


if __name__ == "__main__":
    main()
