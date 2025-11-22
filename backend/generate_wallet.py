from web3 import Web3

acct = Web3().eth.account.create()

print("Your Public Address:")
print(acct.address)

print("\nYour Private Key (keep this secret):")
print(acct.key.hex())
