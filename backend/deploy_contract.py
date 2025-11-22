from solcx import compile_standard, install_solc
from web3 import Web3
from dotenv import load_dotenv
import os, json

load_dotenv()

SEPOLIA_RPC = os.getenv("SEPOLIA_RPC")
ETH_PRIVATE_KEY = os.getenv("ETH_PRIVATE_KEY")
ETH_ADDRESS = os.getenv("ETH_ADDRESS")

with open("VoteLedger.sol") as f:
    src = f.read()

install_solc("0.8.20")
compiled = compile_standard(
    {
        "language": "Solidity",
        "sources": {"VoteLedger.sol": {"content": src}},
        "settings": {"outputSelection": {"*": {"*": ["abi", "evm.bytecode"]}}},
    },
    solc_version="0.8.20",
)

abi = compiled["contracts"]["VoteLedger.sol"]["VoteLedger"]["abi"]
bytecode = compiled["contracts"]["VoteLedger.sol"]["VoteLedger"]["evm"]["bytecode"]["object"]

w3 = Web3(Web3.HTTPProvider(SEPOLIA_RPC))
VoteLedger = w3.eth.contract(abi=abi, bytecode=bytecode)

nonce = w3.eth.get_transaction_count(ETH_ADDRESS)

tx = VoteLedger.constructor().build_transaction({
    "from": ETH_ADDRESS,
    "nonce": nonce,
    "gas": 8_000_000,
    "gasPrice": w3.eth.gas_price
})

signed_tx = w3.eth.account.sign_transaction(tx, ETH_PRIVATE_KEY)
tx_hash = w3.eth.send_raw_transaction(signed_tx.rawTransaction)

print("Deploying...")
receipt = w3.eth.wait_for_transaction_receipt(tx_hash)
print("Contract deployed at:", receipt.contractAddress)
