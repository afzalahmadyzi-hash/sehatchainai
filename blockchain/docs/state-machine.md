# SehatChain AI — On-Chain State Machine & Transition Rules

## Overview
The Sehat Card claims lifecycle is governed on-chain by a deterministic finite state machine (FSM). The state machine is codified directly in `SehatChainRegistry.sol` to guarantee that claims progress strictly in accordance with regulatory rules, preventing fraudulent bypasses, premature approvals, or retroactive tampering.

---

## 1. Status Codes

| Code | Status Enum Name | Description | Terminal? |
|:---:|:---|:---|:---:|
| `0` | `NONE` | Uninitialized / non-existent claim ID | N/A |
| `1` | `SUBMITTED` | Registered on-chain by authorized hospital; awaiting AI audit | No |
| `2` | `UNDER_REVIEW` | AI analysis complete (riskScore < 80); queued for auditor review | No |
| `3` | `APPROVED` | Approved for provincial reimbursement by certified human auditor | **YES** |
| `4` | `REJECTED` | Rejected by certified human auditor (fraud, irregularity, policy breach) | **YES** |
| `5` | `ESCALATED` | Flagged for mandatory senior review (AI score $\ge$ 80, patient dispute, auditor) | No |

---

## 2. Allowed State Transitions

| From Status | To Status | Trigger Function | Caller Role | Condition & Business Logic |
|---|---|---|---|---|
| `0 (NONE)` | `1 (SUBMITTED)` | `registerClaim` | `HOSPITAL_ROLE` | Submitting wallet is registered to `hospitalId`; `packageCode` exists; `amountPkr <= packageRate[packageCode]`. |
| `1 (SUBMITTED)` | `2 (UNDER_REVIEW)` | `recordAnalysis` | `AGENT_ROLE` | AI fraud scoring completed; `riskScore < 80`. Claim ready for routine audit. |
| `1 (SUBMITTED)` | `5 (ESCALATED)` | `recordAnalysis` | `AGENT_ROLE` | AI fraud scoring completed; `riskScore >= 80` (High/Critical risk anomaly). |
| `1 (SUBMITTED)` | `5 (ESCALATED)` | `recordPatientResponse` | `RELAYER_ROLE` | Patient received SMS/call and answered `confirmed == false` (denies treatment). |
| `1 (SUBMITTED)` | `5 (ESCALATED)` | `recordDecision` | `AUDITOR_ROLE` | Human auditor manually flags claim for senior investigation (`decision == 5`). |
| `2 (UNDER_REVIEW)` | `3 (APPROVED)` | `recordDecision` | `AUDITOR_ROLE` | Certified human auditor completes review and approves payment (`decision == 3`). |
| `2 (UNDER_REVIEW)` | `4 (REJECTED)` | `recordDecision` | `AUDITOR_ROLE` | Certified human auditor completes review and rejects claim (`decision == 4`). |
| `2 (UNDER_REVIEW)` | `5 (ESCALATED)` | `recordPatientResponse` | `RELAYER_ROLE` | Patient dispute received (`confirmed == false`) while claim is under review. |
| `2 (UNDER_REVIEW)` | `5 (ESCALATED)` | `recordDecision` | `AUDITOR_ROLE` | Human auditor manually escalates claim (`decision == 5`). |
| `5 (ESCALATED)` | `3 (APPROVED)` | `recordDecision` | `AUDITOR_ROLE` | Senior human auditor investigates anomaly, clears irregularity, and approves (`decision == 3`). |
| `5 (ESCALATED)` | `4 (REJECTED)` | `recordDecision` | `AUDITOR_ROLE` | Senior human auditor confirms fraud/irregularity and rejects claim (`decision == 4`). |

---

## 3. Mermaid State Diagram

```mermaid
stateDiagram-v2
    [*] --> NONE
    
    NONE --> SUBMITTED: registerClaim()<br/>[HOSPITAL_ROLE]
    
    state "SUBMITTED (1)" as SUBMITTED
    state "UNDER_REVIEW (2)" as UNDER_REVIEW
    state "ESCALATED (5)" as ESCALATED
    state "APPROVED (3)" as APPROVED
    state "REJECTED (4)" as REJECTED

    SUBMITTED --> UNDER_REVIEW: recordAnalysis()<br/>[AGENT_ROLE: riskScore < 80]
    SUBMITTED --> ESCALATED: recordAnalysis()<br/>[AGENT_ROLE: riskScore >= 80]
    SUBMITTED --> ESCALATED: recordPatientResponse()<br/>[RELAYER_ROLE: confirmed == false]
    SUBMITTED --> ESCALATED: recordDecision()<br/>[AUDITOR_ROLE: decision == 5]

    UNDER_REVIEW --> APPROVED: recordDecision()<br/>[AUDITOR_ROLE: decision == 3]
    UNDER_REVIEW --> REJECTED: recordDecision()<br/>[AUDITOR_ROLE: decision == 4]
    UNDER_REVIEW --> ESCALATED: recordPatientResponse()<br/>[RELAYER_ROLE: confirmed == false]
    UNDER_REVIEW --> ESCALATED: recordDecision()<br/>[AUDITOR_ROLE: decision == 5]

    ESCALATED --> APPROVED: recordDecision()<br/>[AUDITOR_ROLE: decision == 3]
    ESCALATED --> REJECTED: recordDecision()<br/>[AUDITOR_ROLE: decision == 4]

    note right of APPROVED
        Terminal state:
        Reimbursement approved.
        No further transitions allowed.
    end note

    note right of REJECTED
        Terminal state:
        Claim denied permanently.
        No further transitions allowed.
    end note
```

---

## 4. Forbidden Transitions (Mandatory Test Matrix)

The smart contract explicitly rejects all transitions not listed in the allowed table. Hardhat test suites must assert that each of the following scenarios reverts with the designated custom error:

| Initial State | Attempted Target State | Attempted Function | Caller Role | Expected Revert Reason |
|:---:|:---:|:---:|:---:|:---|
| Any | Any | Any | Unauthorized Caller | `AccessControlUnauthorizedAccount(...)` |
| `0 (NONE)` | Any | `recordAnalysis`, `recordPatientResponse`, `recordDecision`, `getClaim` | Any | `ClaimNotFound(claimId)` |
| `1 (SUBMITTED)` | `1 (SUBMITTED)` | `registerClaim` | `HOSPITAL_ROLE` | `ClaimExists(claimId)` |
| `1 (SUBMITTED)` | `3 (APPROVED)` | `recordDecision` | `AUDITOR_ROLE` | `InvalidTransition(1, 3)` (Must undergo review/escalation first) |
| `1 (SUBMITTED)` | `4 (REJECTED)` | `recordDecision` | `AUDITOR_ROLE` | `InvalidTransition(1, 4)` (Must undergo review/escalation first) |
| `1 (SUBMITTED)` | `3 (APPROVED)` | `recordAnalysis` | `AGENT_ROLE` | **AI agent cannot approve!** Function only transitions to 2 or 5 |
| `1 (SUBMITTED)` | `4 (REJECTED)` | `recordAnalysis` | `AGENT_ROLE` | **AI agent cannot reject!** Function only transitions to 2 or 5 |
| `2 (UNDER_REVIEW)` | `1 (SUBMITTED)` | Any | Any | `InvalidTransition` (No backward demotion) |
| `2 (UNDER_REVIEW)` | `2 (UNDER_REVIEW)` | `recordAnalysis` | `AGENT_ROLE` | `InvalidTransition(2, 2)` (Analysis already recorded) |
| `3 (APPROVED)` | Any | `recordDecision`, `recordAnalysis`, `recordPatientResponse` | Any | `InvalidTransition(3, ...)` (Terminal state immutable) |
| `4 (REJECTED)` | Any | `recordDecision`, `recordAnalysis`, `recordPatientResponse` | Any | `InvalidTransition(4, ...)` (Terminal state immutable) |
| `5 (ESCALATED)` | `1 (SUBMITTED)` | Any | Any | `InvalidTransition` (No backward demotion) |
| `5 (ESCALATED)` | `2 (UNDER_REVIEW)` | Any | Any | `InvalidTransition` (Escalation requires auditor verdict) |
| Any | `0` or `1` or `2` | `recordDecision` | `AUDITOR_ROLE` | `InvalidDecision(decision)` (Auditor can only set 3, 4, 5) |
