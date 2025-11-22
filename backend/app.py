import base64
import hashlib
import json
import random
import uuid
import os
from datetime import datetime, timedelta

from collections import Counter
from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import Column, Integer, String, Boolean, Text, DateTime, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from web3 import Web3
from dotenv import load_dotenv

from cryptography.hazmat.primitives import serialization, hashes
from cryptography.hazmat.primitives.asymmetric import padding


# ============================================================
# ENV CONFIG
# ============================================================

load_dotenv()

SEPOLIA_RPC = os.getenv("SEPOLIA_RPC", "https://ethereum-sepolia-rpc.publicnode.com")
ETH_PRIVATE_KEY = os.getenv("ETH_PRIVATE_KEY")
ETH_ADDRESS = os.getenv("ETH_ADDRESS")
CONTRACT_ADDRESS = os.getenv("CONTRACT_ADDRESS")

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./voting.db")
OTP_EXPIRY_SECONDS = int(os.getenv("OTP_EXPIRY_SECONDS", "300"))
SESSION_EXPIRY_SECONDS = int(os.getenv("SESSION_EXPIRY_SECONDS", "600"))
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", OSError("Set your admin password"))

with open("VoteLedger_abi.json") as f:
    CONTRACT_ABI = json.load(f)


# ============================================================
# DATABASE MODELS
# ============================================================

Base = declarative_base()
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


class Eligibility(Base):
    __tablename__ = "eligibility"
    id = Column(Integer, primary_key=True)
    epic = Column(String, unique=True, index=True)
    otp_hash = Column(String)
    otp_expires_at = Column(DateTime)
    session_token = Column(String, unique=True, index=True)
    session_expires_at = Column(DateTime)
    has_registered_key = Column(Boolean, default=False)
    has_voted = Column(Boolean, default=False)


class KeyRegistration(Base):
    __tablename__ = "key_registrations"
    id = Column(Integer, primary_key=True)
    epic = Column(String, index=True)
    key_hash = Column(String, unique=True, index=True)


class LedgerEntry(Base):
    __tablename__ = "ledger"
    id = Column(Integer, primary_key=True)
    key_hash = Column(String, index=True)
    message = Column(Text)
    signature = Column(Text)
    timestamp = Column(DateTime, default=datetime.utcnow)
    tx_hash = Column(String, index=True)


class Candidate(Base):
    __tablename__ = "candidates"
    id = Column(Integer, primary_key=True)
    name = Column(String, unique=True, index=True)
    party = Column(String)        # NEW
    image_url = Column(String)    # NEW


class ElectionState(Base):
    """
    Singleton table controlling election lifecycle.

    is_open = True  → voting allowed, results locked
    is_open = False → voting disabled, results viewable
    """
    __tablename__ = "election_state"
    id = Column(Integer, primary_key=True)
    is_open = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    closed_at = Column(DateTime, nullable=True)


Base.metadata.create_all(bind=engine)


# ============================================================
# SCHEMAS
# ============================================================

class EPICRequest(BaseModel):
    epic: str


class OTPVerifyRequest(BaseModel):
    epic: str
    otp: str


class OTPVerifyResponse(BaseModel):
    session_token: str


class KeyRegistrationRequest(BaseModel):
    public_key: str  # base64(PEM)


class VoteSubmitRequest(BaseModel):
    public_key: str
    message: str
    signature: str


class CandidateAddRequest(BaseModel):
    name: str
    party: str
    image_url: str


class CandidateRemoveRequest(BaseModel):
    name: str


class LedgerEntryResponse(BaseModel):
    id: int
    key_hash: str
    message: str
    signature: str
    timestamp: str
    tx_hash: str


# ============================================================
# UTILS
# ============================================================

def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def verify_admin(pw: str):
    if pw != ADMIN_PASSWORD:
        raise HTTPException(401, "Unauthorized admin password")


def generate_otp():
    return str(random.randint(100000, 999999))


def hash_otp(otp: str):
    return hashlib.sha256(otp.encode()).hexdigest()


def canon_hash_public_key(public_key_b64: str) -> str:
    """
    Canonical hashing: decode → load key → re-export canonical PEM → hash bytes.
    This guarantees CLI + backend match exactly.
    """
    # Step 1: decode base64 → PEM bytes
    try:
        pem_bytes = base64.b64decode(public_key_b64)
    except Exception:
        raise HTTPException(400, "Invalid base64(public key)")

    # Step 2: load key
    try:
        pub = serialization.load_pem_public_key(pem_bytes)
    except Exception:
        raise HTTPException(400, "Invalid PEM public key")

    # Step 3: export canonical PEM bytes
    canonical_pem = pub.public_bytes(
        serialization.Encoding.PEM,
        serialization.PublicFormat.SubjectPublicKeyInfo,
    )

    # Step 4: hash canonical form
    return hashlib.sha256(canonical_pem).hexdigest()


def verify_rsa_signature(public_key_b64: str, message: str, signature_b64: str) -> bool:
    try:
        pem = base64.b64decode(public_key_b64)
        signature = base64.b64decode(signature_b64)

        public_key = serialization.load_pem_public_key(pem)
        public_key.verify(
            signature,
            message.encode("utf-8"),
            padding.PKCS1v15(),
            hashes.SHA256(),
        )
        return True
    except Exception as e:
        print("[RSA VERIFY ERROR]", e)
        return False


def get_election_state(dbs):
    """
    Ensure there is always exactly one ElectionState row.
    """
    state = dbs.query(ElectionState).first()
    if not state:
        state = ElectionState(is_open=True)
        dbs.add(state)
        dbs.commit()
        dbs.refresh(state)
    return state


# ============================================================
# WEB3
# ============================================================

w3 = Web3(Web3.HTTPProvider(SEPOLIA_RPC))

try:
    contract = w3.eth.contract(
        address=Web3.to_checksum_address(CONTRACT_ADDRESS),
        abi=CONTRACT_ABI,
    )
except Exception as e:
    print("[WARN] Could not load contract:", e)
    contract = None


# ============================================================
# FASTAPI + CORS
# ============================================================

app = FastAPI(
    title="Anonymous Voting Backend (Canonical Hashed Keys, Sepolia)",
    version="6.0.0",
    description=(
        "Public keys never stored; canonical hashing ensures end-to-end "
        "deterministic verification. Election results locked until admin closes."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================================
# ELIGIBILITY
# ============================================================

@app.post("/eligibility/otp-request")
def request_otp(data: EPICRequest):
    dbs = next(db())
    epic = data.epic.strip().upper()

    otp = generate_otp()
    hashed = hash_otp(otp)
    expiry = datetime.utcnow() + timedelta(seconds=OTP_EXPIRY_SECONDS)

    record = dbs.query(Eligibility).filter_by(epic=epic).first()
    if not record:
        record = Eligibility(epic=epic)
        dbs.add(record)

    record.otp_hash = hashed
    record.otp_expires_at = expiry
    dbs.commit()

    # In real system you’d email this; here it’s just logged for demo
    print(f"[OTP] EPIC={epic}, OTP={otp}")
    return {"detail": "OTP sent (printed in logs for demo)"}


@app.post("/eligibility/otp-verify", response_model=OTPVerifyResponse)
def verify_otp(data: OTPVerifyRequest):
    dbs = next(db())
    epic = data.epic.strip().upper()

    record = dbs.query(Eligibility).filter_by(epic=epic).first()
    if not record:
        raise HTTPException(400, "EPIC not found")

    if not record.otp_hash or not record.otp_expires_at:
        raise HTTPException(400, "OTP not requested")

    if datetime.utcnow() > record.otp_expires_at:
        raise HTTPException(400, "OTP expired")

    if hash_otp(data.otp) != record.otp_hash:
        raise HTTPException(400, "Incorrect OTP")

    token = str(uuid.uuid4())
    record.session_token = token
    record.session_expires_at = datetime.utcnow() + timedelta(
        seconds=SESSION_EXPIRY_SECONDS
    )
    dbs.commit()

    return OTPVerifyResponse(session_token=token)


# ============================================================
# KEY REGISTRATION
# ============================================================

@app.post("/registration/register-key")
def register_key(
    data: KeyRegistrationRequest,
    session_token: str = Header(None),
):
    if not session_token:
        raise HTTPException(401, "Missing session_token header")

    dbs = next(db())
    record = dbs.query(Eligibility).filter_by(session_token=session_token).first()

    if not record:
        raise HTTPException(401, "Invalid session_token")

    if datetime.utcnow() > record.session_expires_at:
        raise HTTPException(401, "Session expired")

    if record.has_registered_key:
        raise HTTPException(400, "EPIC already registered a key")

    key_hash = canon_hash_public_key(data.public_key)

    if dbs.query(KeyRegistration).filter_by(key_hash=key_hash).first():
        raise HTTPException(400, "This public key is already registered")

    dbs.add(KeyRegistration(epic=record.epic, key_hash=key_hash))
    record.has_registered_key = True
    dbs.commit()

    return {"detail": "Hashed public key registered"}


# ============================================================
# VOTE SUBMISSION
# ============================================================

@app.post("/vote/submit")
def submit_vote(data: VoteSubmitRequest):
    dbs = next(db())

    # Check election is open
    state = get_election_state(dbs)
    if not state.is_open:
        raise HTTPException(400, "Election is closed; no more votes accepted")

    if not verify_rsa_signature(data.public_key, data.message, data.signature):
        raise HTTPException(400, "Invalid RSA signature")

    key_hash = canon_hash_public_key(data.public_key)

    reg = dbs.query(KeyRegistration).filter_by(key_hash=key_hash).first()
    if not reg:
        raise HTTPException(400, "Public key not registered")

    elig = dbs.query(Eligibility).filter_by(epic=reg.epic).first()
    if elig.has_voted:
        raise HTTPException(400, "EPIC already voted")

    if dbs.query(LedgerEntry).filter_by(key_hash=key_hash).first():
        raise HTTPException(400, "This key already cast a vote")

    if contract is None:
        raise HTTPException(500, "Blockchain contract not loaded")

    from_addr = Web3.to_checksum_address(ETH_ADDRESS)
    nonce = w3.eth.get_transaction_count(from_addr, "pending")

    gas_estimate = contract.functions.appendVote(
        data.public_key,
        data.message,
        data.signature,
    ).estimate_gas({"from": from_addr})

    gas_limit = int(gas_estimate * 1.25)

    try:
        tx = contract.functions.appendVote(
            data.public_key,
            data.message,
            data.signature,
        ).build_transaction(
            {
                "from": from_addr,
                "nonce": nonce,
                "gas": gas_limit,
                "gasPrice": w3.eth.gas_price,
            }
        )

        signed = w3.eth.account.sign_transaction(tx, ETH_PRIVATE_KEY)
        tx_hash = w3.eth.send_raw_transaction(signed.raw_transaction)
        receipt = w3.eth.wait_for_transaction_receipt(tx_hash)

    except Exception as e:
        raise HTTPException(500, f"Blockchain error: {e}")

    entry = LedgerEntry(
        key_hash=key_hash,
        message=data.message,
        signature=data.signature,
        tx_hash=tx_hash.hex(),
    )
    dbs.add(entry)

    elig.has_voted = True
    dbs.delete(reg)
    dbs.commit()
    dbs.refresh(entry)

    return {
        "detail": "Vote recorded on-chain",
        "tx_hash": entry.tx_hash,
        "block_number": receipt.blockNumber,
        "ledger_index": entry.id,
    }


# ============================================================
# CANDIDATES
# ============================================================

@app.post("/admin/candidates/add")
def admin_add_candidate(
    data: CandidateAddRequest,
    admin_password: str = Header(None),
):
    verify_admin(admin_password)
    dbs = next(db())

    if dbs.query(Candidate).filter_by(name=data.name).first():
        raise HTTPException(400, "Candidate already exists")

    dbs.add(
        Candidate(
            name=data.name,
            party=data.party,
            image_url=data.image_url,
        )
    )
    dbs.commit()

    return {
        "detail": "Candidate added",
        "name": data.name,
        "party": data.party,
        "image_url": data.image_url,
    }


@app.delete("/admin/candidates/remove")
def admin_remove_candidate(
    data: CandidateRemoveRequest,
    admin_password: str = Header(None),
):
    verify_admin(admin_password)
    dbs = next(db())

    rec = dbs.query(Candidate).filter_by(name=data.name).first()
    if not rec:
        raise HTTPException(404, "Candidate not found")

    dbs.delete(rec)
    dbs.commit()

    return {"detail": "Candidate removed", "name": data.name}


@app.get("/candidates")
def list_candidates():
    dbs = next(db())
    rows = dbs.query(Candidate).order_by(Candidate.id.asc()).all()
    return [
        {
            "name": c.name,
            "party": c.party,
            "image_url": c.image_url,
        }
        for c in rows
    ]


# ============================================================
# LEDGER (RESULTS – LOCKED UNTIL ELECTION CLOSED)
# ============================================================

@app.get("/ledger/by-public-key", response_model=list[LedgerEntryResponse])
def ledger_by_public_key(public_key_b64: str):
    dbs = next(db())

    state = get_election_state(dbs)
    if state.is_open:
        raise HTTPException(
            403,
            "Election is still in progress; results are locked until admin closes it.",
        )

    key_hash = canon_hash_public_key(public_key_b64)
    rows = (
        dbs.query(LedgerEntry)
        .filter_by(key_hash=key_hash)
        .order_by(LedgerEntry.id.asc())
        .all()
    )

    return [
        LedgerEntryResponse(
            id=r.id,
            key_hash=r.key_hash,
            message=r.message,
            signature=r.signature,
            timestamp=r.timestamp.isoformat(),
            tx_hash=r.tx_hash,
        )
        for r in rows
    ]


@app.get("/ledger/full")
def full_ledger():
    dbs = next(db())

    state = get_election_state(dbs)
    if state.is_open:
        raise HTTPException(
            403,
            "Election is still in progress; results are locked until admin closes it.",
        )

    rows = dbs.query(LedgerEntry).order_by(LedgerEntry.id.asc()).all()
    return [
        {
            "id": r.id,
            "key_hash": r.key_hash,
            "message": r.message,
            "signature": r.signature,
            "timestamp": r.timestamp.isoformat(),
            "tx_hash": r.tx_hash,
        }
        for r in rows
    ]


# ============================================================
# ADMIN: ELECTION LIFECYCLE (OPEN/CLOSE/RESET)
# ============================================================

@app.post("/admin/election/open")
def admin_open_election(admin_password: str = Header(None)):
    verify_admin(admin_password)
    dbs = next(db())
    state = get_election_state(dbs)
    state.is_open = True
    state.closed_at = None
    dbs.commit()
    return {"detail": "Election opened. Voting enabled, results locked."}


@app.post("/admin/election/close")
def admin_close_election(admin_password: str = Header(None)):
    verify_admin(admin_password)
    dbs = next(db())
    state = get_election_state(dbs)
    state.is_open = False
    state.closed_at = datetime.utcnow()
    dbs.commit()
    return {"detail": "Election closed. Voting disabled, results can be viewed."}


@app.post("/admin/election/reset")
def admin_reset_election(admin_password: str = Header(None)):
    """
    Erase all data of previous elections and reset state.
    This clears:
      - ledger entries
      - key registrations
      - eligibility records
      - candidates
      - election state (reinitialized to open)
    """
    verify_admin(admin_password)
    dbs = next(db())

    # Delete all rows from election-related tables
    dbs.query(LedgerEntry).delete()
    dbs.query(KeyRegistration).delete()
    dbs.query(Eligibility).delete()
    dbs.query(Candidate).delete()
    dbs.query(ElectionState).delete()

    # Re-create fresh open election state
    state = ElectionState(is_open=True)
    dbs.add(state)

    dbs.commit()

    return {
        "detail": "Election data reset. All previous data erased. New election is open.",
    }

@app.get("/results/summary")
def results_summary():
    dbs = next(db())

    # Ensure election is closed
    state = get_election_state(dbs)
    if state.is_open:
        raise HTTPException(
            403,
            "Election is still in progress; results are locked until admin closes it."
        )

    # Load all votes
    rows = dbs.query(LedgerEntry).all()
    if not rows:
        return {"detail": "No votes cast"}

    # Parse messages: expected format "candidate:<name>"
    votes = []
    for r in rows:
        print(r.message)
        msg = r.message.strip()
        if msg.startswith("candidate:"):
            candidate_name = msg.split("candidate:", 1)[1].strip()
            votes.append(candidate_name)
        else:
            votes.append(msg)

    tally = Counter(votes)
    total = sum(tally.values())

    summary = []
    for name, count in tally.items():
        summary.append({
            "candidate": name,
            "votes": count,
            "percentage": round((count / total) * 100, 2)
        })

    # Sort by votes descending
    summary.sort(key=lambda x: x["votes"], reverse=True)

    return {
        "total_votes": total,
        "results": summary
    }

@app.get("/election/status")
def election_status():
    """
    Returns current election state for frontends:

      {
        "is_open": true/false,
        "election_over": true/false,
        "closed_at": ISO8601 or null
      }
    """
    dbs = next(db())
    state = get_election_state(dbs)

    return {
        "is_open": state.is_open,
        "election_over": (not state.is_open),
        "closed_at": state.closed_at.isoformat() if state.closed_at else None,
    }


# ============================================================
# ROOT
# ============================================================

@app.get("/")
def root():
    return {
        "status": "ok",
        "version": "6.0.0",
        "message": "Anonymous Voting Backend (canonical hashed keys, admin-controlled election lifecycle)",
        "docs": "/docs",
    }
