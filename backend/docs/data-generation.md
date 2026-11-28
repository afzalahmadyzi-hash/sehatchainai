# SehatChain AI — Synthetic Benchmark Data Generator Specification

This document defines the generation protocol, distributions, fraud injection rules, and 9 hand-picked benchmark demo claims.

---

## 1. Generator Parameters & Seeding Protocol

- **Random Generator Seed:** `Faker.seed(42)`, `random.seed(42)`, `numpy.random.seed(42)`
- **Temporal Window:** Claims span from `2026-08-01` to `2026-11-24` (UTC).
- **Scale:**
  - **20 Hospitals** across 4 Khyber Pakhtunkhwa districts:
    - 15 Registered (`ACTIVE`) with enrolled Avalanche wallets.
    - 5 Unregistered (`SUSPENDED` / unlisted) to simulate unaccredited clinic billing fraud.
  - **15 Packages:** Codes 101 through 115 matching KP Sehat Card rates.
  - **300 Families:** 300 unique `family_ref` hashes representing 1,200 individual citizen `patient_ref` hashes.
  - **500 Claims Total:**
    - 450 Legitimate Clean Claims (90%).
    - 50 Seeded Fraudulent Claims (10%) across 6 distinct fraud archetypes.

---

## 2. Hospital Distribution (20 Facilities)

| # | Hospital Name | District | Status | On-Chain Enrolled | Avalanche Wallet Address |
|---|---|---|---|---|---|
| 1 | Khyber Teaching Hospital (KTH) | Peshawar | ACTIVE | Yes | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
| 2 | Lady Reading Hospital (LRH) | Peshawar | ACTIVE | Yes | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |
| 3 | Hayatabad Medical Complex (HMC) | Peshawar | ACTIVE | Yes | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` |
| 4 | Peshawar Institute of Cardiology (PIC) | Peshawar | ACTIVE | Yes | `0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65` |
| 5 | Mardan Medical Complex (MMC) | Mardan | ACTIVE | Yes | `0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc` |
| 6 | Bacha Khan Medical Complex | Swabi | ACTIVE | Yes | `0x976EA74026E726554dB657fA54763abd0C3a0aa9` |
| 7 | Saidu Teaching Hospital | Swat | ACTIVE | Yes | `0x14dC79964da2C08b23698B3D3cc7Ca32193d9955` |
| 8 | Ayub Teaching Hospital (ATH) | Abbottabad | ACTIVE | Yes | `0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f` |
| 9 | DHQ Hospital Charsadda | Charsadda | ACTIVE | Yes | `0xa0Ee7A142d267C1f36714E4a8F75612F20a79720` |
| 10 | DHQ Hospital Nowshera | Nowshera | ACTIVE | Yes | `0xBcd4042DE499D14e55001CcbB24a551F3b954096` |
| 11 | Swat Medical Complex | Swat | ACTIVE | Yes | `0x71bE63f3384f5fb98995898A86B02Fb2426c5788` |
| 12 | Abbottabad International Hospital | Abbottabad | ACTIVE | Yes | `0xFABB0ac9d68B0B445fB7357272Ff202C5651694a` |
| 13 | Al-Khidmat Hospital Peshawar | Peshawar | ACTIVE | Yes | `0x1CBd3b2770909D4e10f157cABC84C7264073C9Ec` |
| 14 | Northwest General Hospital | Peshawar | ACTIVE | Yes | `0xdF3e18d64BC6A983f673Ab319CCaE4f1a57C7097` |
| 15 | Rehman Medical Institute (RMI) | Peshawar | ACTIVE | Yes | `0xcd3B766CCDd6AE721141F452C550Ca635964ce71` |
| 16 | Al-Shifa Surgical Clinic (Unaccredited) | Peshawar | SUSPENDED | No | `0x2546BcD3c84621e976D8185a91A922aE77ECEc30` |
| 17 | Frontier Health Center (Unregistered) | Mardan | SUSPENDED | No | `0xbDA5747bFD65F08deb54cb465eB87D40e51B197E` |
| 18 | Malakand Private Clinic (Unregistered) | Swat | SUSPENDED | No | `0xdD2FD4581271e230360230F9337D5c0430Bf44C0` |
| 19 | Hazara Poly Clinic (Unregistered) | Abbottabad | SUSPENDED | No | `0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199` |
| 20 | Peshawar Medicare (Suspended License) | Peshawar | SUSPENDED | No | `0x09db74A253d8F786e245a472C8e3B72818A23d5E` |

---

## 3. The 6 Seeded Fraud Distribution Archetypes (~50 Claims)

```
Total Seeded Fraud: 50 Claims
├── 1. Upcoding Violations (12 claims)
├── 2. Duplicate Admissions (10 claims)
├── 3. Volume Spikes (8 claims)
├── 4. Unregistered Hospitals (8 claims)
├── 5. Diagnosis-Procedure Mismatches (7 claims)
└── 6. Family Annual Limit Exceeded (5 claims)
```

1. **`upcoding` (12 Claims):** Hospital inflates billing to or beyond 100% of ceiling rate while providing minimal inpatient care (e.g. Normal Delivery billed as C-Section, 0 days stay).
2. **`duplicate_admission` (10 Claims):** Same citizen (`patient_ref`) billed simultaneously at two different hospitals or billed twice for the same surgery on the same day.
3. **`volume_spike` (8 Claims):** A clinic experiences a $> 3\times$ statistical spike in Appendectomies or Dialysis sessions over a 48-hour period.
4. **`unregistered_hospital` (8 Claims):** Ghost hospital facilities submitting claims through unaccredited addresses.
5. **`dx_procedure_mismatch` (7 Claims):** Eye cataract diagnosis code (`H25`) billed under Knee Replacement (`M17`).
6. **`family_limit` (5 Claims):** High-frequency billing exhausting the family's annual Rs 1,000,000 threshold.

---

## 4. The 9 Hand-Picked Benchmark Demo Claims

These 9 pre-scripted benchmark claims provide 100% deterministic demo coverage for the Team1 hackathon presentation:

| ID | Ref | Hospital | Package & ICD-10 | PKR Amount | Fraud Type / Archetype | Expected Findings | Final Score | Expected Status |
|---|---|---|---|---|---|---|---|---|
| **D-1** | `SC-2026-000101` | KTH (Peshawar) | 101 Appendectomy (`K35`) | PKR 48,000 | **CLEAN** | None | 15 (LOW) | `2 UNDER_REVIEW` |
| **D-2** | `SC-2026-000102` | LRH (Peshawar) | 103 C-Section (`O82`) | PKR 95,000 | **UPCODING** | `EXCEEDS_PACKAGE_CAP`<br>`SAME_DAY_MAJOR_SURGERY` | 95 (CRIT) | `5 ESCALATED` |
| **D-3** | `SC-2026-000103` | ATH (Abbottabad) | 110 Dialysis (`N18`) | PKR 14,500 | **CLEAN** | None | 12 (LOW) | `3 APPROVED` (Auditor) |
| **D-4** | `SC-2026-000104` | MMC (Mardan) | 102 Cholecystectomy (`K80`) | PKR 78,000 | **DUPLICATE ADMISSION** | `OVERLAPPING_ADMISSION`<br>`GHOST_PATIENT_SIMULTANEOUS` | 85 (CRIT) | `5 ESCALATED` |
| **D-5** | `SC-2026-000105` | Al-Shifa (Unregistered) | 105 Cataract (`H25`) | PKR 35,000 | **UNREGISTERED HOSPITAL** | `HOSPITAL_UNREGISTERED` | 82 (CRIT) | `5 ESCALATED` |
| **D-6** | `SC-2026-000106` | PIC (Peshawar) | 106 Angioplasty (`I21`) | PKR 340,000 | **CLEAN** | None | 18 (LOW) | `2 UNDER_REVIEW` |
| **D-7** | `SC-2026-000107` | HMC (Peshawar) | 109 Knee Replacement (`M17`) | PKR 245,000 | **DX MISMATCH** | `ICD10_PACKAGE_MISMATCH` (Billed `H25`) | 80 (CRIT) | `5 ESCALATED` |
| **D-8** | `SC-2026-000108` | Swat Medical | 114 Pneumonia (`J18`) | PKR 40,000 | **VOLUME SPIKE** | `HOSPITAL_VOLUME_SPIKE` (>4x 30d median) | 85 (CRIT) | `5 ESCALATED` |
| **D-9** | `SC-2026-000109` | DHQ Charsadda | 111 Fracture (`S72`) | PKR 72,000 | **FAMILY LIMIT** | `FAMILY_ANNUAL_LIMIT_EXCEEDED` | 80 (CRIT) | `4 REJECTED` (Auditor) |

---

## 5. Seed Execution CLI

The generator script `backend/scripts/generate_synthetic_data.py` executes the deterministic generation:

```bash
cd backend
python scripts/generate_synthetic_data.py --seed 42 --hospitals 20 --families 300 --claims 500
```

The script outputs `sehatchain_benchmark.json` and automatically seeds the SQLite database `sehatchain.db`, guaranteeing reproducible demonstrations.
