# SehatChain AI — Frontend Architecture & Design System

## Step 3: Information Architecture & Route Map

### 1. App Router Route Map & Route Groups

```
src/app/
├── layout.tsx                                 # Root shell, font loaders, React Query & Theme providers
├── page.tsx                                   # Default redirect -> /login or role home
├── login/
│   └── page.tsx                              # Authentication entrypoint
├── (admin)/                                   # Route group: ADMIN role guard
│   ├── layout.tsx                            # Admin navigation layout (sidebar + topbar)
│   ├── admin/
│   │   ├── page.tsx                          # Admin macro KPI dashboard
│   │   ├── hospitals/
│   │   │   └── page.tsx                      # Hospital enrollment & wallet directory
│   │   └── analytics/
│   │       └── page.tsx                      # Financial integrity & volume-spike analytics
├── (hospital)/                                # Route group: HOSPITAL role guard
│   ├── layout.tsx                            # Hospital navigation layout
│   ├── hospital/
│   │   ├── page.tsx                          # Hospital facility overview & quick submission
│   │   └── claims/
│   │       ├── page.tsx                      # Hospital-scoped claims queue
│   │       └── new/
│   │           └── page.tsx                  # New claim submission form with ceiling validator
├── (auditor)/                                 # Route group: AUDITOR role guard
│   ├── layout.tsx                            # Auditor navigation layout
│   ├── auditor/
│   │   ├── page.tsx                          # Prioritized audit worklist (Risk/Escalated first)
│   │   └── claims/
│   │       └── [id]/
│   │           └── page.tsx                  # Deep forensic investigation & decision terminal
├── claims/                                    # Shared role-aware route
│   └── [id]/
│       └── page.tsx                          # Read-only or role-adapted claim detail
├── verify/
│   └── page.tsx                              # Public on-chain cryptographic verifier
└── patient/
    └── page.tsx                              # Citizen transparency & dispute portal
```

---

### 2. Route Specifications

| Route | Purpose | Role Guard | Exact Endpoints | Server vs Client | Loading / Empty / Error UI |
|---|---|---|---|---|---|
| `/login` | User authentication & role dispatch | Public (redirects if authenticated) | `POST /api/auth/login` | Client: handles form input, credential validation, memory auth state. | Skeleton form / N/A / Red error banner on bad credentials. |
| `/admin` | Macro KP Sehat Card system overview | `ADMIN` | `GET /api/dashboard/summary`<br>`GET /api/health` | Client: live polling stats and chart re-renders. | StatCard skeletons / N/A / Retryable error card if API down. |
| `/admin/hospitals` | Enrolled hospital directory & wallet onboarding | `ADMIN` | `GET /api/hospitals`<br>`POST /api/hospitals` | Client: modal state, live wallet table, form submission. | Table skeleton rows / Empty hospital state / Error alert with retry. |
| `/admin/analytics` | Anomaly detection, volume spikes, fund protection | `ADMIN` | `GET /api/dashboard/summary`<br>`GET /api/packages` | Client: interactive Recharts timelines and breakdown charts. | Chart skeleton cards / Empty chart message / Error state. |
| `/hospital` | Hospital dashboard, facility stats, status summary | `HOSPITAL` | `GET /api/claims?hospital_id={id}`<br>`GET /api/packages` | Client: facility-scoped live feed and submission shortcuts. | Stat skeletons / No claims submitted yet / Error banner. |
| `/hospital/claims` | List and search hospital's claims | `HOSPITAL` | `GET /api/claims?hospital_id={id}&page&size&filters` | Client: search debounce, status filter dropdowns, pagination. | Table skeleton / "No claims found matching filters" / Error table state. |
| `/hospital/claims/new` | Multi-step claim submission form with ceiling check | `HOSPITAL` | `GET /api/packages`<br>`POST /api/claims` | Client: dynamic package ceiling check, Web Crypto SHA-256 calculation. | Form field shimmer / N/A / Revert modal with ceiling explanation. |
| `/auditor` | Prioritized forensic queue for human auditors | `AUDITOR` | `GET /api/claims?status=2,5&page&size` | Client: risk sorting, fast filter pills, search. | Table skeleton / "Zero pending audits in queue" / Error banner. |
| `/auditor/claims/[id]` | Deep forensic audit, AI breakdown, decision panel | `AUDITOR` | `GET /api/claims/{id}`<br>`GET /api/claims/{id}/analysis`<br>`POST /api/claims/{id}/decisions`<br>`POST /api/claims/{id}/analyze` | Client: interactive tabs, decision modal, on-chain verification trigger. | Full detail skeleton / 404 Claim Not Found / Action error toasts. |
| `/claims/[id]` | Universal claim view (role-adapted) | Authenticated | `GET /api/claims/{id}`<br>`GET /api/claims/{id}/blockchain` | Client: adapts decision controls based on authenticated user role. | Full detail skeleton / 404 Claim Not Found / Error state. |
| `/patient` | Citizen portal: lookup claims by CNIC & dispute | Public | `POST /api/patient/verify`<br>`POST /api/patient/respond`<br>`POST /api/patient/complaints` | Client: local CNIC validation, one-click confirm/dispute, complaint modal. | Card shimmer / "No claims billed under this CNIC" / Dispute error alert. |
| `/verify` | Independent public on-chain verification | Public | `POST /api/claims/{id}/verify`<br>`GET /api/claims/{id}/blockchain` | Client: QR scanner support, hash comparison engine, event log viewer. | Verification card skeleton / 404 Not Found / Verification failure banner. |

---

### 3. State Management & React Query Strategy

#### Query Key Hierarchy & Cache Tags
```typescript
export const queryKeys = {
  auth: {
    me: ["auth", "me"] as const,
  },
  dashboard: {
    summary: ["dashboard", "summary"] as const,
    health: ["dashboard", "health"] as const,
  },
  packages: {
    all: ["packages", "list"] as const,
  },
  hospitals: {
    all: (page?: number, size?: number) => ["hospitals", "list", { page, size }] as const,
  },
  claims: {
    list: (filters: Record<string, unknown>) => ["claims", "list", filters] as const,
    detail: (id: string) => ["claims", "detail", id] as const,
    analysis: (id: string) => ["claims", "analysis", id] as const,
    blockchain: (id: string) => ["claims", "blockchain", id] as const,
    verify: (id: string, fp?: string) => ["claims", "verify", id, fp] as const,
  },
  patient: {
    claims: (cnicRef: string) => ["patient", "claims", cnicRef] as const,
  },
};
```

#### Cache Invalidation Rules
- **After Claim Registration (`POST /claims`):** Invalidate `claims.list`, `dashboard.summary`.
- **After AI Analysis (`POST /claims/{id}/analyze`):** Invalidate `claims.detail(id)`, `claims.analysis(id)`, `claims.list`, `dashboard.summary`.
- **After Auditor Decision (`POST /claims/{id}/decisions`):** Invalidate `claims.detail(id)`, `claims.analysis(id)`, `claims.blockchain(id)`, `claims.list`, `dashboard.summary`.
- **After Patient Dispute (`POST /patient/respond`):** Invalidate `claims.detail(id)`, `claims.list`, `patient.claims`, `dashboard.summary`.

#### Blockchain Transaction Polling Strategy
- On dispatch of an on-chain transaction (e.g. `registerClaim`, `recordDecision`, `recordPatientResponse`), set initial state to `PENDING`.
- Poll `/claims/{id}/blockchain` every **2,000ms** (2 seconds).
- Termination Conditions:
  - Stop polling immediately if status transitions to `CONFIRMED` or `FAILED`.
  - Max polling window: **60 seconds**.
  - If 60 seconds elapses without confirmation: transition visual state to `SLOW CONFIRMATION` and prompt: *"Transaction broadcasted to Avalanche mempool. Check Explorer for final inclusion."*

---

### 4. Authentication Architecture

- **Token Storage:** The JWT access token obtained from `POST /api/auth/login` is kept **strictly in memory** (React state / closure) to prevent XSS credential exfiltration.
- **Refresh / Reload Strategy:** On full page reload:
  1. Frontend executes `GET /api/auth/me`.
  2. If the user had an active session (or future httpOnly cookie), in-memory token state is restored.
  3. During demo mode, fallback session storage contains a cryptographically protected session descriptor without sensitive health data.
- **401 Interceptor:** Axios response interceptor monitors all responses. On status code `401 Unauthorized`, it wipes auth memory, invalidates React Query auth cache, renders toast: *"Session expired. Please log in again."*, and redirects to `/login`.
- **Role Guard per Route Group:**
  - `(admin)/layout.tsx`: Checks `user.role === 'ADMIN'`. If false, redirects to authorized home.
  - `(hospital)/layout.tsx`: Checks `user.role === 'HOSPITAL'`.
  - `(auditor)/layout.tsx`: Checks `user.role === 'AUDITOR'`.

---

### 5. API Client & Mock Layer Architecture

#### Client Architecture (`lib/api/client.ts`)
- Initialized with `NEXT_PUBLIC_API_URL` (default: `http://127.0.0.1:8000/api`).
- Automatically un-envelopes API responses: `{ data: T, meta?: Meta }` $\rightarrow$ `T`.
- Standardizes errors into structured `ApiError` (`code`, `message`, `status`).
- Attaches `X-Request-Id: uuidv4()` on every outgoing request for end-to-end tracing.

#### Mock Layer (`lib/mocks/`)
- Mocks maintain **identical TypeScript signatures** to the live client functions.
- Controlled via `NEXT_PUBLIC_USE_MOCKS=true`.
- When active, an ambient amber badge reads **"DEMO DATA (MOCK ENGINE)"** fixed in the top navigation bar to maintain honest reporting (Rule 3).

---

### 6. Environment Variables

```env
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api
NEXT_PUBLIC_USE_MOCKS=false
NEXT_PUBLIC_EXPLORER_URL=https://testnet.snowtrace.io
NEXT_PUBLIC_CHAIN_ID=43113
NEXT_PUBLIC_PRESENTER_MODE=false
```

---

### 7. Directory Tree Structure

```
frontend/
├── docs/                                      # Phase 0 architectural documentation
│   ├── requirements.md                       # Functional & non-functional requirements
│   ├── user-flows.md                         # Detailed interaction flows & 7-step demo
│   ├── architecture.md                       # IA, state, auth, and design system specs
│   ├── component-plan.md                     # Component hierarchy, props, and a11y notes
│   ├── api-integration.md                    # Screen-to-endpoint integration matrix
│   └── wireframes.md                         # Low-fidelity ASCII UI wireframes
├── types/
│   └── contract.ts                           # Strict shared-context TypeScript interfaces & enums
├── src/
│   ├── app/                                  # Next.js 14 App Router routes & layouts
│   ├── components/                           # Modular UI components
│   │   ├── shell/                            # AppShell, Sidebar, Topbar, DemoBadge
│   │   ├── ui/                               # StatusBadge, RiskBadge, RiskGauge, StatCard
│   │   ├── claims/                           # ClaimsTable, FindingsPanel, SummaryTabs
│   │   ├── blockchain/                       # TxCard, TxTimeline, VerifyResult
│   │   ├── forms/                            # ClaimForm, DecisionForm
│   │   └── feedback/                         # EmptyState, ErrorState, Skeletons
│   ├── lib/
│   │   ├── api/                              # Axios client, auth, claims, packages, hospitals
│   │   ├── mocks/                            # Mock data generators with identical signatures
│   │   └── utils/                            # Hashing, currency formatting, date helpers
│   └── styles/                               # Tailwind base, components, and presenter mode CSS
```

---

## Step 4: Design System Specification

### 1. Palette & Surface Colors

- **Primary Base Navy:** `#0B1B3F` (Deep Slate Navy — evokes institutional authority, trust, and auditing rigor)
- **Surfaces & Cards:** `#FFFFFF` (Pure White) with subtle border `#E2E8F0` (Slate-200)
- **Canvas Background:** `#F8FAFC` (Slate-50)
- **Accent Teals / Blues:** `#0D9488` (Teal-600) and `#0284C7` (Sky-600)
- **Avalanche Identity Red:** `#E84142` (Used exclusively on blockchain explorer badges and network pills)

### 2. Semantic Status & Risk Matrix (With Mandatory Text Labels)

> **Accessibility Rule:** Color alone is never used to convey status. Every indicator renders an icon + explicit text label.

| Token | Status / Risk Code | Background | Text Color | Border | Accompanying Icon | Text Label |
|---|---|---|---|---|---|---|
| `status-none` | 0 NONE | `#F1F5F9` | `#475569` | `#CBD5E1` | `Circle` | None |
| `status-submitted` | 1 SUBMITTED | `#EFF6FF` | `#1D4ED8` | `#BFDBFE` | `UploadCloud` | Submitted |
| `status-under-review` | 2 UNDER_REVIEW | `#FFFBEB` | `#B45309` | `#FDE68A` | `Clock` | Under Review |
| `status-approved` | 3 APPROVED | `#ECFDF5` | `#047857` | `#A7F3D0` | `CheckCircle2` | Approved |
| `status-rejected` | 4 REJECTED | `#FFF1F2` | `#BE123C` | `#FECDD3` | `XCircle` | Rejected |
| `status-escalated` | 5 ESCALATED | `#FAF5FF` | `#7E22CE` | `#E9D5FF` | `ShieldAlert` | Escalated |
| `risk-low` | LOW (0–29) | `#F0FDF4` | `#15803D` | `#BBF7D0` | `ShieldCheck` | Low Risk (0–29) |
| `risk-medium` | MEDIUM (30–59) | `#FEFCE8` | `#A16207` | `#FEF08A` | `AlertCircle` | Medium Risk (30–59) |
| `risk-high` | HIGH (60–79) | `#FFF7ED` | `#C2410C` | `#FED7AA` | `AlertTriangle` | High Risk (60–79) |
| `risk-critical` | CRITICAL (80–100) | `#FEF2F2` | `#B91C1C` | `#FECACA` | `Flame` | Critical Risk (80–100) |

### 3. Typography Scale

- **Family:** `Inter`, `-apple-system`, `BlinkMacSystemFont`, `sans-serif`
- **Monospace (Hashes & Codes):** `JetBrains Mono`, `ui-monospace`, `monospace`
- **Scale:**
  - Display (Hero / KPIs): `32px` (`2rem`), Line-height `38px`, Bold (700)
  - Heading 1: `24px` (`1.5rem`), Line-height `32px`, Bold (700)
  - Heading 2: `18px` (`1.125rem`), Line-height `26px`, SemiBold (600)
  - Subheading / Table Headers: `14px` (`0.875rem`), Line-height `20px`, Medium (500)
  - Body Text: `14px` (`0.875rem`), Line-height `22px`, Regular (400)
  - Caption / Timestamps / Monospace: `12px` (`0.75rem`), Line-height `16px`, Regular (400)
  - Microcopy / Pill Text: `11px` (`0.6875rem`), Line-height `14px`, SemiBold (600)

### 4. Spacing, Radius, & Elevation

- **Base Unit:** `4px` grid system (`p-1` = 4px, `p-2` = 8px, `p-3` = 12px, `p-4` = 16px, `p-6` = 24px, `p-8` = 32px).
- **Border Radii:**
  - Small pills & badges: `rounded-full` or `rounded-md` (6px)
  - Input fields & buttons: `rounded-lg` (8px)
  - Cards & modals: `rounded-xl` (12px)
  - Banners & Hero Containers: `rounded-2xl` (16px)
- **Elevation Shadows:**
  - `shadow-sm`: `0 1px 2px 0 rgb(0 0 0 / 0.05)` (Standard table rows, small cards)
  - `shadow-md`: `0 4px 6px -1px rgb(0 0 0 / 0.1)` (Action cards, open dropdowns)
  - `shadow-xl`: `0 20px 25px -5px rgb(0 0 0 / 0.1)` (Modals, alert dialogs)

### 5. Table Density & Form Patterns

- **Table Density:**
  - Row height: `48px` compact, `56px` standard.
  - Cell padding: `px-4 py-3`.
  - Alternating rows: subtle hover `hover:bg-slate-50/80`.
- **Form Patterns:**
  - Vertical stacked form layout.
  - Active focus states: `focus:ring-2 focus:ring-teal-500 focus:border-transparent`.
  - Required fields indicated by `<span aria-hidden="true">*</span>` with descriptive label.
- **Toast Patterns:**
  - Position: Bottom-right (`bottom-4 right-4`).
  - Auto-dismiss: `4000ms` for success, persistent for critical transaction errors.

### 6. Presenter Mode Specification (Hackathon Live Demo)

- Toggled via `NEXT_PUBLIC_PRESENTER_MODE=true` or hotkey `Ctrl + Shift + P`.
- Increases body base font from `14px` to `16px`, headings to `28px`, table cells to `16px`.
- Adds high-contrast callout rings around on-chain hash comparisons and AI risk gauges.
- Expands transaction card details automatically so judges can read block numbers from a projector at a distance.
