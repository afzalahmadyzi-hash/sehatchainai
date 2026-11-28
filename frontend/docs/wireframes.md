# SehatChain AI — Low-Fidelity UI Wireframes

This document provides architectural wireframes for the six core platform views, mapping visual hierarchy, accessibility callouts, error messaging placements, and honest blockchain indicators.

---

## 1. Hospital New Claim (`/hospital/claims/new`)

```text
+--------------------------------------------------------------------------------------------------+
| [LOGO] SehatChain AI   | Dashboard | My Claims | New Claim (Active) |   [Avalanche C-Chain: 43113]  |
+--------------------------------------------------------------------------------------------------+
|                                                                                                  |
| <- Back to Claims Queue                                                                          |
|                                                                                                  |
| HOSPITAL PORTAL: REGISTER SEHAT CARD CLAIM                                                       |
| Tamper-evident on Avalanche • Zero-PII stored on public ledger                                   |
|                                                                                                  |
| +-[PRIVACY BANNER]-----------------------------------------------------------------------------+ |
| | (i) Binding Rule 1: Citizen names and CNICs are pseudonymized via HMAC-SHA256 prior to chain. | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[CLAIM REGISTRATION FORM]--------------------------------------------------------------------+ |
| |                                                                                              | |
| | 1. Patient Identifiers (Off-Chain Pseudonymization)                                          | |
| | Patient CNIC (13-15 digits)*              Family Head CNIC (13-15 digits)*                   | |
| | [ 1730112345671                          ] [ 1730198765431                          ]        | |
| |                                                                                              | |
| | 2. Package & Diagnostic Classification                                                        | |
| | Package Selection*                        ICD-10 Diagnosis Code*                             | |
| | [ 101 - Appendectomy                 [v] ] [ K35                                    ]        | |
| | Authorized Ceiling: PKR 60,000                                                               | |
| |                                                                                              | |
| | 3. Chronology                                                                                | |
| | Admission Date (UTC)*                     Discharge Date (UTC)*                              | |
| | [ 2026-11-20                             ] [ 2026-11-23                             ]        | |
| |                                                                                              | |
| | 4. Financial Request                                                                         | |
| | Total Claim Amount (Whole PKR)*                                                              | |
| | [ 48000                                  ]                                                   | |
| | [OK] Within authorized ceiling (PKR 48,000 <= PKR 60,000)                                    | |
| | (If amount > 60,000: [!] Amount exceeds ceiling! Contract will automatically revert)        | |
| |                                                                                              | |
| | 5. Medical Discharge Summary Attachment                                                      | |
| | Discharge Summary PDF/Scan*                                                                  | |
| | [ Browse File... ] discharge_summary_anon.pdf (Computed SHA-256: e3b0c44298fc1c149afb...)   | |
| |                                                                                              | |
| | 6. Procedure Notes (Off-Chain Only)                                                          | |
| | [ Emergency laparoscopic appendectomy performed with uneventful recovery.                 ] | |
| |                                                                                              | |
| | [ CANCEL ]                              [ SUBMIT & REGISTER ON AVALANCHE (Ctrl+Enter) ]     | |
| +----------------------------------------------------------------------------------------------+ |
+--------------------------------------------------------------------------------------------------+
```

---

## 2. Auditor Queue (`/auditor`)

```text
+--------------------------------------------------------------------------------------------------+
| [LOGO] SehatChain AI   | Audit Worklist (Active) | Verified Ledgers |   [Role: AUDITOR] [Sign Out] |
+--------------------------------------------------------------------------------------------------+
|                                                                                                  |
| FORENSIC AUDIT QUEUE                                                                             |
| Automated AI risk assessment pre-audit • Only human auditors may Approve or Reject               |
|                                                                                                  |
| +-[FILTER & SEARCH BAR]------------------------------------------------------------------------+ |
| | [Q Search Claim Ref (SC-2026-...), ID, or ICD-10...]                                         | |
| | Filter Status: [ All Statuses (Active: 2 UNDER_REVIEW, 5 ESCALATED) [v] ]                     | |
| | Filter Risk:   [ All Risk Levels (Default: Highest First)           [v] ]                     | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[WORKLIST TABLE (Dense 48px rows)]-----------------------------------------------------------+ |
| | CLAIM REF     | PROCEDURE & DIAGNOSIS | BILLED (PKR) | AI RISK SCORE    | STATUS     | ACTION | |
| |---------------+-----------------------+--------------+------------------+------------+--------| |
| | SC-2026-000102| C-Section (O82)       | PKR 95,000   | [!] 95 CRITICAL  | ESCALATED  | [Audit>| |
| | SC-2026-000105| Cataract (H25)        | PKR 35,000   | [!] 82 CRITICAL  | ESCALATED  | [Audit>| |
| | SC-2026-000101| Appendectomy (K35)    | PKR 48,000   | [*] 15 LOW       | UND_REVIEW | [Audit>| |
| | SC-2026-000109| Knee Replacement (M17)| PKR 250,000  | [*] 20 LOW       | UND_REVIEW | [Audit>| |
| | SC-2026-000103| Dialysis Session (N18)| PKR 14,500   | [v] 12 LOW       | APPROVED   | [View >| |
| +----------------------------------------------------------------------------------------------+ |
| | Showing 1 to 5 of 24 claims                       [< Previous] [Page 1 of 5] [Next >]         | |
+--------------------------------------------------------------------------------------------------+
```

---

## 3. Auditor Investigation & Decision Terminal (`/auditor/claims/[id]`)

```text
+--------------------------------------------------------------------------------------------------+
| <- Back to Audit Queue                                                                           |
|                                                                                                  |
| CLAIM SC-2026-000102                       [STATUS: 5 ESCALATED]     [RISK: 95/100 CRITICAL]     |
| Hospital: Lady Reading Hospital (LRH)   |  Billed: PKR 95,000 (Authorized Ceiling: PKR 55,000)   |
|                                                                                                  |
| +-[TOP ACTIONS BAR]----------------------------------------------------------------------------+ |
| | [ (i) RE-EVALUATE AI RISK ]        [ (#) VERIFY ON AVALANCHE FUJI ]                          | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[CRYPTOGRAPHIC ON-CHAIN PROOF]---------------------------------------------------------------+ |
| | Fingerprint Match: [v] VERIFIED (Stored hash on Avalanche matches database state)            | |
| | Stored Avalanche Fingerprint:  0x9a8f27b41c0e32d56a78910b2c3d4e5f...                         | |
| | Current Canonical JSON Hash:   0x9a8f27b41c0e32d56a78910b2c3d4e5f...                         | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[AI FORENSIC HEURISTIC FLAGS]----------------------------------------------------------------+ |
| | [!] EXCEEDS_PACKAGE_CAP (+50 Weight)                                                         | |
| |     Claim amount PKR 95,000 exceeds package authorized ceiling of PKR 55,000.                | |
| | [!] SAME_DAY_MAJOR_SURGERY (+35 Weight)                                                      | |
| |     Inpatient C-Section discharge recorded on same date as admission (Duration: 0 days).     | |
| | [!] CITIZEN_DISPUTE_ESCALATION                                                               | |
| |     Patient submitted dispute via relayer: "I was never admitted for this procedure".        | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[BILINGUAL SUMMARY TABS]---------------------------------------------------------------------+ |
| | [ Citizen Plain Summary (English/Urdu) ]  |  [ Technical Auditor Forensic Breakdown ]        | |
| |                                                                                              | |
| | English: Disputed claim: Billed for C-Section at unauthorized rate of PKR 95,000.            | |
| | Urdu (RTL): Sehat Card claim disputed by registered citizen.                                 | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[HUMAN AUDITOR DECISION PANEL (Enforced by Smart Contract)]-----------------------------------+ |
| | Binding Rule 2: AI may not approve or reject. Human auditor decision required.              | |
| |                                                                                              | |
| | Auditor Reason Note (Hashed on-chain as reasonHash, >= 20 characters)*:                      | |
| | [ Forensic bed census confirmed patient was not admitted. Upcoded amount exceeds ceiling.  ] | |
| |                                                                                              | |
| | [ APPROVE CLAIM (3) ]       [ REJECT CLAIM (4) ]       [ ESCALATE TO COMMITTEE (5) ]         | |
| +----------------------------------------------------------------------------------------------+ |
+--------------------------------------------------------------------------------------------------+
```

---

## 4. Patient Verification & Dispute Portal (`/patient`)

```text
+--------------------------------------------------------------------------------------------------+
| [LOGO] SehatCard Transparency  | Citizen Verification Portal |           [Language: EN | UR]     |
+--------------------------------------------------------------------------------------------------+
|                                                                                                  |
| VERIFY CLAIMS BILLED IN YOUR NAME                                                                |
| Protect your family's Sehat Card entitlement against ghost billing and unauthorized claims.       |
|                                                                                                  |
| +-[CNIC LOOKUP CONTAINER]----------------------------------------------------------------------+ |
| | Enter 13-Digit CNIC Number:                                                                  | |
| | [ 1730112345671                                ]  [ LOOKUP MY CLAIMS ]                       | |
| | (Lock) Privacy Guarantee: Raw CNIC is never stored on blockchain. Pseudonymized with secret. | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[FOUND CLAIMS (1 Record)]--------------------------------------------------------------------+ |
| | Procedure: Appendectomy (Package 101)                 Hospital: Khyber Teaching Hospital     | |
| | Dates:     2026-11-20 to 2026-11-23                   Billed Amount: PKR 48,000              | |
| |                                                                                              | |
| | Explanation: Treatment for acute appendicitis including surgical removal and 3 days stay.    | |
| |                                                                                              | |
| | Did you or your dependent receive this treatment?                                            | |
| | [ (v) YES, I RECEIVED THIS CARE ]      [ (X) NO, DISPUTE THIS FAKE CLAIM ]                   | |
| |                                                                                              | |
| | Need to report illegal cash demands? [ File Structured Complaint ]                          | |
| +----------------------------------------------------------------------------------------------+ |
+--------------------------------------------------------------------------------------------------+
```

---

## 5. Public On-Chain Verifier (`/verify`)

```text
+--------------------------------------------------------------------------------------------------+
| [LOGO] SehatChain AI   | Independent Public Audit Console |       [Avalanche Network: Online]   |
+--------------------------------------------------------------------------------------------------+
|                                                                                                  |
| INDEPENDENT CRYPTOGRAPHIC VERIFICATION                                                           |
| Verify claim integrity directly against the Avalanche C-Chain smart contract.                   |
|                                                                                                  |
| +-[VERIFICATION QUERY]-------------------------------------------------------------------------+ |
| | Enter Claim ID (UUIDv4) or Reference:                                                        | |
| | [ aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa        ]  [ SCAN RECEIPT QR ]  [ AUDIT INTEGRITY ]    | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[VERDICT BANNER: VERIFIED]-------------------------------------------------------------------+ |
| | [SHIELD-CHECK] VERIFIED AUTHENTIC ON AVALANCHE FUJI                                          | |
| | The record in the health department database matches the exact cryptographic fingerprint      | |
| | committed on-chain at time of registration. Zero tampering detected.                          | |
| |                                                                                              | |
| | On-Chain Fingerprint:  0x3f7b8c...4a12                                                       | |
| | Computed DB Hash:      0x3f7b8c...4a12                                                       | |
| | Current State:         2 - UNDER_REVIEW                                                      | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[IMMUTABLE ON-CHAIN EVENT HISTORY]-----------------------------------------------------------+ |
| | 1. ClaimRegistered: Hospital 0x7099... -> Pkg 101 -> PKR 48,000 (Block #412098)             | |
| | 2. AnalysisRecorded: Score 15 (LOW) -> State shifted to 2 UNDER_REVIEW (Block #412102)        | |
| | 3. PatientResponded: Citizen confirmed treatment via relayer (Block #412115)                 | |
| +----------------------------------------------------------------------------------------------+ |
+--------------------------------------------------------------------------------------------------+
```

---

## 6. Admin Executive Governance Dashboard (`/admin`)

```text
+--------------------------------------------------------------------------------------------------+
| [LOGO] SehatChain AI   | System Overview (Active) | Hospitals | Analytics |     [ADMIN: KP Gov]  |
+--------------------------------------------------------------------------------------------------+
|                                                                                                  |
| KHYBER PAKHTUNKHWA SEHAT CARD GOVERNANCE CONSOLE                                                 |
| Avalanche Fuji C-Chain Contract: 0x5FbDB2315678afecb367f032d93F642f64180aa3                     |
|                                                                                                  |
| +-[KPI METRIC CARDS]---------------------------------------------------------------------------+ |
| | [ TOTAL BILLED ]       | [ FRAUD PREVENTED ]   | [ UNDER AUDIT ]      | [ ON-CHAIN HEALTH ]  | |
| | PKR 148,250,000        | PKR 28,400,000        | 34 Claims            | AVALANCHE FUJI       | |
| | 1,420 Total Claims     | 18 Rejected / Disputed| 12 Escalated         | Latency: 1.2s (PONG) | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[VISUAL ANALYTICS]---------------------------------------------------------------------------+ |
| | CLAIMS BY STATUS (Bar Chart)                 | FRAUD RISK BREAKDOWN (Donut Chart)            | |
| | Submitted:    [||||||||||||        ] 240     | [G] Low (0-29):      68%                      | |
| | Under Review: [||||||              ] 120     | [Y] Medium (30-59):  18%                      | |
| | Escalated:    [||                  ]  45     | [O] High (60-79):     9%                      | |
| | Approved:     [||||||||||||||||||||] 980     | [R] Critical (80+):   5%                      | |
| | Rejected:     [|                   ]  35     |                                               | |
| +----------------------------------------------------------------------------------------------+ |
|                                                                                                  |
| +-[RECENT ON-CHAIN TRANSACTIONS]---------------------------------------------------------------+ |
| | METHOD              | CLAIM REF       | TX HASH                   | STATUS    | EXPLORER     | |
| |---------------------+-----------------+---------------------------+-----------+--------------| |
| | recordDecision      | SC-2026-000102  | 0x7b12...98c1             | CONFIRMED | [Snowtrace >]| |
| | recordPatientResp   | SC-2026-000105  | 0x3a4f...21e4             | CONFIRMED | [Snowtrace >]| |
| | registerClaim       | SC-2026-000124  | 0x9f01...66a3             | PENDING   | [Snowtrace >]| |
| +----------------------------------------------------------------------------------------------+ |
+--------------------------------------------------------------------------------------------------+
```
