// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract VoteLedger {
    event VoteRecorded(
        uint256 index,
        bytes32 indexed publicKeyHash,
        string publicKey,
        string message,
        string signature,
        uint256 timestamp
    );

    uint256 public count = 0;

    struct Entry {
        string publicKey;
        string message;
        string signature;
        uint256 timestamp;
    }

    mapping(uint256 => Entry) public entries;

    function appendVote(
        string calldata publicKey,
        string calldata message,
        string calldata signature
    ) external returns (uint256) {
        entries[count] = Entry(publicKey, message, signature, block.timestamp);

        emit VoteRecorded(
            count,
            keccak256(bytes(publicKey)),
            publicKey,
            message,
            signature,
            block.timestamp
        );

        count++;
        return count - 1;
    }
}
