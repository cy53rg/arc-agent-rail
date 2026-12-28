// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title ArcAgentPolicyGuard
/// @notice Non-custodial on-chain spend policy registry and receipt anchor for autonomous
///         AI agents settling USDC across Circle Arc, CCTP v2, and Circle Gateway x402 rails.
contract ArcAgentPolicyGuard {
    struct AgentPolicy {
        address principal;
        uint64 maxPerTxUsdc;      // 6-decimal USDC base units (1_000_000 = 1.00 USDC)
        uint64 dailyCapUsdc;      // 6-decimal USDC daily ceiling
        uint64 spentTodayUsdc;    // Cumulative USDC settled in the active 24h window
        uint64 windowStart;       // Start timestamp of active 24h budget window
        uint64 expiresAt;         // Unix timestamp when policy expires (0 = no expiry)
        uint32 allowedDomainsMask;// Bitmask of allowed Circle CCTP v2 destination domains (bit d = 1 << d)
        bool active;
    }

    struct SpendReceipt {
        address agent;
        address recipient;
        uint64 amountUsdc;
        uint32 destinationDomain;
        bytes32 paymentRef;       // EIP-3009 nonce or CCTP v2 burn tx / message hash
        uint64 recordedAt;
    }

    mapping(address => AgentPolicy) public policies;
    mapping(bytes32 => bool) public usedPaymentRefs;
    mapping(bytes32 => SpendReceipt) public receipts;

    event PolicyConfigured(
        address indexed agent,
        address indexed principal,
        uint64 maxPerTxUsdc,
        uint64 dailyCapUsdc,
        uint64 expiresAt,
        uint32 allowedDomainsMask
    );
    event PolicyRevoked(address indexed agent, address indexed principal);
    event SpendAuthorizedAndRecorded(
        bytes32 indexed paymentRef,
        address indexed agent,
        address indexed recipient,
        uint64 amountUsdc,
        uint32 destinationDomain
    );

    error ZeroAddress();
    error InvalidLimits();
    error UnauthorizedPrincipal();
    error PolicyInactive();
    error PolicyExpired();
    error PerTxCapExceeded();
    error DailyCapExceeded();
    error DomainNotAllowed();
    error DuplicatePaymentRef();
    error InvalidPaymentRef();

    /// @notice Register or update a non-custodial USDC spend policy for an AI agent.
    function setPolicy(
        address agent,
        uint64 maxPerTxUsdc,
        uint64 dailyCapUsdc,
        uint64 expiresAt,
        uint32 allowedDomainsMask
    ) external {
        if (agent == address(0)) revert ZeroAddress();
        if (maxPerTxUsdc == 0 || dailyCapUsdc < maxPerTxUsdc) revert InvalidLimits();

        AgentPolicy storage existing = policies[agent];
        if (existing.principal != address(0) && existing.principal != msg.sender) {
            revert UnauthorizedPrincipal();
        }

        uint64 currentWindow = existing.windowStart == 0 ? uint64(block.timestamp) : existing.windowStart;
        policies[agent] = AgentPolicy({
            principal: msg.sender,
            maxPerTxUsdc: maxPerTxUsdc,
            dailyCapUsdc: dailyCapUsdc,
            spentTodayUsdc: existing.spentTodayUsdc,
            windowStart: currentWindow,
            expiresAt: expiresAt,
            allowedDomainsMask: allowedDomainsMask,
            active: true
        });

        emit PolicyConfigured(agent, msg.sender, maxPerTxUsdc, dailyCapUsdc, expiresAt, allowedDomainsMask);
    }

    /// @notice Immediately revoke an agent policy.
    function revokePolicy(address agent) external {
        AgentPolicy storage p = policies[agent];
        if (p.principal != msg.sender) revert UnauthorizedPrincipal();
        p.active = false;
        emit PolicyRevoked(agent, msg.sender);
    }

    /// @notice Pure/view preflight check callable off-chain by MCP servers or on-chain by facilitators.
    function checkSpendPolicy(
        address agent,
        uint64 amountUsdc,
        uint32 destinationDomain
    ) external view returns (bool ok, string memory reason) {
        AgentPolicy memory p = policies[agent];
        if (!p.active) return (false, "POLICY_INACTIVE");
        if (p.expiresAt != 0 && block.timestamp > p.expiresAt) return (false, "POLICY_EXPIRED");
        if (amountUsdc == 0 || amountUsdc > p.maxPerTxUsdc) return (false, "PER_TX_CAP_EXCEEDED");
        if (destinationDomain >= 32 || (p.allowedDomainsMask & (uint32(1) << destinationDomain)) == 0) {
            return (false, "DOMAIN_NOT_ALLOWED");
        }

        uint64 effectiveSpent = (block.timestamp >= p.windowStart + 1 days) ? 0 : p.spentTodayUsdc;
        if (uint256(effectiveSpent) + uint256(amountUsdc) > uint256(p.dailyCapUsdc)) {
            return (false, "DAILY_CAP_EXCEEDED");
        }
        return (true, "PASS");
    }

    /// @notice Record a settled or authorized USDC payment reference against an agent's rolling budget.
    function recordAuthorizedSpend(
        address recipient,
        uint64 amountUsdc,
        uint32 destinationDomain,
        bytes32 paymentRef
    ) external {
        if (recipient == address(0)) revert ZeroAddress();
        if (paymentRef == bytes32(0)) revert InvalidPaymentRef();
        if (usedPaymentRefs[paymentRef]) revert DuplicatePaymentRef();

        AgentPolicy storage p = policies[msg.sender];
        if (!p.active) revert PolicyInactive();
        if (p.expiresAt != 0 && block.timestamp > p.expiresAt) revert PolicyExpired();
        if (amountUsdc == 0 || amountUsdc > p.maxPerTxUsdc) revert PerTxCapExceeded();
        if (destinationDomain >= 32 || (p.allowedDomainsMask & (uint32(1) << destinationDomain)) == 0) {
            revert DomainNotAllowed();
        }

        if (block.timestamp >= p.windowStart + 1 days) {
            p.windowStart = uint64(block.timestamp);
            p.spentTodayUsdc = 0;
        }
        if (uint256(p.spentTodayUsdc) + uint256(amountUsdc) > uint256(p.dailyCapUsdc)) {
            revert DailyCapExceeded();
        }

        p.spentTodayUsdc += amountUsdc;
        usedPaymentRefs[paymentRef] = true;
        receipts[paymentRef] = SpendReceipt({
            agent: msg.sender,
            recipient: recipient,
            amountUsdc: amountUsdc,
            destinationDomain: destinationDomain,
            paymentRef: paymentRef,
            recordedAt: uint64(block.timestamp)
        });

        emit SpendAuthorizedAndRecorded(paymentRef, msg.sender, recipient, amountUsdc, destinationDomain);
    }
}
