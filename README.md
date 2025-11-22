# vote-sutra

# Setup Instructions
## Backend
- Install Python & setup virtual environment
- cd to backend directory
- Run `pip install -r requirements.txt`
- Rename .env.example to .env
- Fill `SEPOLIA_RPC` environment variable with a testnet node.
- Run `python generate_wallet.py` to generate public and private wallet keys. Fill `ETH_PRIVATE_KEY` and `ETH_ADDRESS` variables in .env with the output.
- Run `python deploy_contract.py` to generate the contract address, and fill this address to `CONTRACT_ADDRESS` and `DEPLOY_BLOCK`.
- Modify other environment variables, if necessary.
- Run `uvicorn app:app` for backend server.

## Frontend
- Install Node.js & npm
- cd into the frontend directory.
- Rename .env.example to .env and fill the variables.
- Run `npm run dev`

To independently verify your vote, using the ledger, use the `independent_vote_validation.py` with the first CLI argument as the public key from the browser.(WARNING! - Slow)
