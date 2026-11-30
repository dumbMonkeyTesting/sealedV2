// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice HYPE sits in this vault until the one-time key signs a recipient.
contract SealedPool {
    enum FeeMode {
        FixedUsd,
        Percent,
        FixedHype
    }

    address public owner;
    address public feeRecipient;
    FeeMode public feeMode;
    uint256 public usdFee;
    uint256 public hypePerUsd;
    uint256 public feeBps;
    uint256 public flatHypeFee;
    uint256 public claimGasReserve;

    struct Note {
        uint128 payout;
        uint128 reserve;
        bool exists;
        bool claimed;
    }

    mapping(address => Note) public notes;

    error NotOwner();
    error BadNote();
    error BadValue();
    error BadSignature();
    error AlreadyClaimed();
    error TransferFailed();
    error BadFee();

    event Deposited(address indexed note, address indexed from, uint256 payout, uint256 fee);
    event Claimed(address indexed note, address indexed to, uint256 payout);
    event FeeUpdated(FeeMode mode, uint256 usdFee, uint256 hypePerUsd, uint256 feeBps, uint256 flatHypeFee);

    constructor(address feeRecipient_, uint256 hypePerUsd_, uint256 claimGasReserve_) {
        if (feeRecipient_ == address(0) || hypePerUsd_ == 0) revert BadFee();
        owner = feeRecipient_;
        feeRecipient = feeRecipient_;
        feeMode = FeeMode.FixedUsd;
        usdFee = 1 ether;
        hypePerUsd = hypePerUsd_;
        feeBps = 100;
        flatHypeFee = 0.01 ether;
        claimGasReserve = claimGasReserve_;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    function feeFor(uint256 payout) public view returns (uint256) {
        if (feeMode == FeeMode.FixedUsd) return (hypePerUsd * usdFee) / 1 ether;
        if (feeMode == FeeMode.Percent) return (payout * feeBps) / 10_000;
        return flatHypeFee;
    }

    function quote(uint256 payout) external view returns (uint256 fee, uint256 reserve, uint256 total) {
        fee = feeFor(payout);
        reserve = claimGasReserve;
        total = payout + fee + reserve;
    }

    function deposit(address note) external payable {
        if (note == address(0) || notes[note].exists) revert BadNote();
        uint256 reserve = claimGasReserve;
        uint256 payout;
        uint256 fee;
        if (feeMode == FeeMode.Percent) {
            if (msg.value <= reserve) revert BadValue();
            uint256 base = msg.value - reserve;
            payout = (base * 10_000) / (10_000 + feeBps);
            fee = base - payout;
        } else {
            fee = feeFor(0);
            if (msg.value <= fee + reserve) revert BadValue();
            payout = msg.value - fee - reserve;
        }
        if (payout == 0 || payout > type(uint128).max || reserve > type(uint128).max) revert BadValue();
        notes[note] = Note(uint128(payout), uint128(reserve), true, false);
        if (fee > 0) {
            (bool ok,) = feeRecipient.call{value: fee}("");
            if (!ok) revert TransferFailed();
        }
        emit Deposited(note, msg.sender, payout, fee);
    }

    function claim(address note, address recipient, bytes calldata signature) external {
        Note memory stored = notes[note];
        if (!stored.exists || stored.claimed) revert AlreadyClaimed();
        if (recipient == address(0)) revert BadNote();
        bytes32 payload = keccak256(abi.encode(block.chainid, address(this), note, recipient));
        bytes32 digest = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", payload));
        if (_recover(digest, signature) != note) revert BadSignature();
        notes[note].claimed = true;
        (bool paid,) = recipient.call{value: stored.payout}("");
        if (!paid) revert TransferFailed();
        if (stored.reserve > 0) {
            (bool gasPaid,) = msg.sender.call{value: stored.reserve}("");
            if (!gasPaid) revert TransferFailed();
        }
        emit Claimed(note, recipient, stored.payout);
    }

    function setFeeMode(FeeMode mode) external onlyOwner {
        feeMode = mode;
        emit FeeUpdated(mode, usdFee, hypePerUsd, feeBps, flatHypeFee);
    }

    function setUsdFee(uint256 next) external onlyOwner {
        usdFee = next;
        emit FeeUpdated(feeMode, next, hypePerUsd, feeBps, flatHypeFee);
    }

    function setHypePerUsd(uint256 next) external onlyOwner {
        if (next == 0) revert BadFee();
        hypePerUsd = next;
        emit FeeUpdated(feeMode, usdFee, next, feeBps, flatHypeFee);
    }

    function setFeeBps(uint256 next) external onlyOwner {
        if (next > 10_000) revert BadFee();
        feeBps = next;
        emit FeeUpdated(feeMode, usdFee, hypePerUsd, next, flatHypeFee);
    }

    function setFlatHypeFee(uint256 next) external onlyOwner {
        flatHypeFee = next;
        emit FeeUpdated(feeMode, usdFee, hypePerUsd, feeBps, next);
    }

    function setClaimGasReserve(uint256 next) external onlyOwner {
        if (next > type(uint128).max) revert BadFee();
        claimGasReserve = next;
    }

    function setFeeRecipient(address next) external onlyOwner {
        if (next == address(0)) revert BadFee();
        feeRecipient = next;
    }

    function setOwner(address next) external onlyOwner {
        if (next == address(0)) revert BadFee();
        owner = next;
    }

    function _recover(bytes32 digest, bytes calldata signature) internal pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 32))
            v := byte(0, calldataload(add(signature.offset, 64)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        return ecrecover(digest, v, r, s);
    }
}
