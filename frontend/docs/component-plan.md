# SehatChain AI — Component Architecture & Specification Plan

This document details the complete component hierarchy, TypeScript property signatures, UI states, and WCAG 2.1 AA accessibility implementations.

---

## Component Plan Overview

```
src/components/
├── shell/
│   ├── AppShell.tsx                          # Core responsive container, sidebar docking, content slot
│   ├── Sidebar.tsx                           # Vertical navigation with role filtering & collapse
│   ├── Topbar.tsx                            # Breadcrumb, network indicator, demo badge, profile menu
│   └── DemoBadge.tsx                         # Ambient badge indicating simulated mock data
├── ui/
│   ├── StatCard.tsx                          # KPI metric card with trend indicator and loading skeleton
│   ├── StatusBadge.tsx                       # State pill with icon, semantic background, and text label
│   ├── RiskBadge.tsx                         # Risk level pill (LOW/MED/HIGH/CRITICAL) with score range
│   └── RiskGauge.tsx                         # Semi-circular SVG gauge visualizing 0-100 risk score
├── claims/
│   ├── ClaimsTable.tsx                       # Dense claims worklist with multi-criteria sort & filter
│   ├── FindingsPanel.tsx                     # AI heuristic violation card with weight, evidence, & category
│   └── SummaryTabs.tsx                       # Bilingual toggle: English (LTR) vs Urdu (RTL)
├── blockchain/
│   ├── TxCard.tsx                            # Transaction state monitor with explorer link & honest states
│   ├── TxTimeline.tsx                        # Chronological lifecycle timeline reconstructed from chain events
│   └── VerifyResult.tsx                      # Cryptographic proof comparison card (VERIFIED / MISMATCH)
├── forms/
│   ├── ClaimForm.tsx                         # Hospital submission form with client SHA-256 calculator
│   └── DecisionForm.tsx                      # Human auditor adjudication panel with confirmation modal
└── feedback/
    ├── EmptyState.tsx                        # Informative empty view with actionable next step
    ├── ErrorState.tsx                        # Resilient error view with retry action button
    └── Skeletons.tsx                         # Accessible shimmer placeholders matching target layout
```

---

## Detailed Component Specifications

### 1. `AppShell`
- **Purpose:** Primary application frame hosting the responsive layout, docked sidebar on desktop, slide-out drawer on mobile, and top header bar.
- **Props Signature:**
  ```typescript
  interface AppShellProps {
    children: React.ReactNode;
    role: "ADMIN" | "HOSPITAL" | "AUDITOR" | "PUBLIC";
    currentPath: string;
  }
  ```
- **States:** Default (desktop expanded), Mobile Drawer Open, Mobile Drawer Closed.
- **A11y Notes:** `<main id="main-content">` landmark; skip-to-content link provided at the top of the DOM (`href="#main-content"`).

---

### 2. `Sidebar`
- **Purpose:** Role-aware vertical navigation menu with icon + label pairings.
- **Props Signature:**
  ```typescript
  interface SidebarProps {
    role: "ADMIN" | "HOSPITAL" | "AUDITOR" | "PUBLIC";
    isOpen: boolean;
    onClose: () => void;
  }
  ```
- **States:** Collapsed on mobile, Expanded on desktop, Active link highlighted.
- **A11y Notes:** `<nav aria-label="Main Navigation">`; active route link features `aria-current="page"`.

---

### 3. `Topbar`
- **Purpose:** Displays breadcrumbs, Avalanche C-Chain network pill, live health indicator, DemoBadge, and user role switcher.
- **Props Signature:**
  ```typescript
  interface TopbarProps {
    onMenuToggle: () => void;
    networkStatus: "CONNECTED" | "UNAVAILABLE";
    chainId: number;
    userEmail?: string;
    userRole?: string;
    onLogout?: () => void;
  }
  ```
- **States:** Connected to RPC, Disconnected (ambient amber warning), Presenter Mode active.
- **A11y Notes:** `<header role="banner">`; network indicator has `aria-live="polite"` for connection state shifts.

---

### 4. `DemoBadge`
- **Purpose:** Renders an ambient, non-dismissible banner or badge whenever `NEXT_PUBLIC_USE_MOCKS === true`.
- **Props Signature:**
  ```typescript
  interface DemoBadgeProps {
    className?: string;
  }
  ```
- **States:** Visible (when mock flag is true), Hidden (live backend).
- **A11y Notes:** Text is clearly labeled: `"DEMO DATA (MOCK ENGINE)"`; contrast ratio > 7:1 (deep amber on light amber).

---

### 5. `StatCard`
- **Purpose:** Displays high-level quantitative metrics on dashboards (Total Claims, Disbursed PKR, Escalated Count).
- **Props Signature:**
  ```typescript
  interface StatCardProps {
    title: string;
    value: string | number;
    subtitle?: string;
    icon: React.ComponentType<{ className?: string }>;
    variant?: "default" | "success" | "warning" | "danger" | "purple";
    isLoading?: boolean;
  }
  ```
- **States:** Default, Loading (renders shimmer skeleton matching exact height), Trend Positive, Trend Negative.
- **A11y Notes:** Card title rendered as `<h3>`; value wrapped in `<span aria-label="...">` with formatted currency.

---

### 6. `ClaimsTable`
- **Purpose:** Dense, sortable audit queue for hospitals and auditors with filter dropdowns and pagination controls.
- **Props Signature:**
  ```typescript
  interface ClaimsTableProps {
    claims: Claim[];
    packagesMap: Map<number, Package>;
    isLoading: boolean;
    page: number;
    totalPages: number;
    onPageChange: (newPage: number) => void;
    onSortChange: (column: string, direction: "asc" | "desc") => void;
    onRowClick: (claimId: string) => void;
    selectedStatus?: ClaimStatus;
    onStatusFilterChange?: (status?: ClaimStatus) => void;
    selectedRiskLevel?: RiskLevel;
    onRiskFilterChange?: (risk?: RiskLevel) => void;
  }
  ```
- **States:** Loading (5 table row skeletons), Empty (No matching claims), Populated rows, Row hovered.
- **A11y Notes:** Proper `<table>`, `<thead>`, `<tbody>`, `<th scope="col">` with `aria-sort="ascending" | "descending"`.

---

### 7. `StatusBadge`
- **Purpose:** Explicitly communicates claim lifecycle state (`0 NONE`, `1 SUBMITTED`, `2 UNDER_REVIEW`, `3 APPROVED`, `4 REJECTED`, `5 ESCALATED`).
- **Props Signature:**
  ```typescript
  interface StatusBadgeProps {
    status: ClaimStatus;
    size?: "sm" | "md" | "lg";
  }
  ```
- **States:** Rendered matching the semantic status token matrix.
- **A11y Notes:** Uses text label + dedicated icon; never color alone. Includes invisible screen-reader prefix: `<span className="sr-only">Status: </span>`.

---

### 8. `RiskBadge`
- **Purpose:** Communicates AI-scored fraud severity level (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`).
- **Props Signature:**
  ```typescript
  interface RiskBadgeProps {
    level: RiskLevel;
    score?: number;
    size?: "sm" | "md";
  }
  ```
- **States:** Low (Green), Medium (Yellow), High (Orange), Critical (Red).
- **A11y Notes:** Displays `"85/100 • Critical Risk"`. Contrast ratio exceeds 4.5:1 across all variants.

---

### 9. `RiskGauge`
- **Purpose:** Visualizes numerical fraud risk (0–100) using a radial SVG gauge with color-coded arc segments.
- **Props Signature:**
  ```typescript
  interface RiskGaugeProps {
    score: number;
    level: RiskLevel;
    size?: number; // default 140px
  }
  ```
- **States:** Animated stroke transition on mount; static fallback for `prefers-reduced-motion`.
- **A11y Notes:** `role="meter"` with `aria-valuenow={score}`, `aria-valuemin={0}`, `aria-valuemax={100}`, `aria-valuetext={`${score} out of 100, ${level} risk`}`.

---

### 10. `FindingsPanel`
- **Purpose:** Renders individual heuristic violations detected by the AI agent (e.g. Rate Cap Exceeded, Same-Day Major Surgery).
- **Props Signature:**
  ```typescript
  interface Finding {
    code: string;
    title?: string;
    severity: RiskLevel;
    weight: number;
    description: string;
    evidence?: Record<string, string | number>;
  }

  interface FindingsPanelProps {
    findings: Finding[];
    isLoading?: boolean;
  }
  ```
- **States:** Populated findings list, Clean state (No fraud patterns detected), Loading skeleton.
- **A11y Notes:** Each finding is an `<article>` with `<h4 className="font-bold">` and structured definition lists `<dl>` for evidence key-values.

---

### 11. `SummaryTabs`
- **Purpose:** Bilingual toggle displaying the citizen-facing plain summary and the technical auditor forensic summary with full RTL support for Urdu.
- **Props Signature:**
  ```typescript
  interface SummaryTabsProps {
    patientSummary?: string;
    auditorSummary?: string;
    defaultTab?: "patient" | "auditor";
  }
  ```
- **States:** Patient tab active, Auditor tab active.
- **A11y Notes:** Implements ARIA tablist pattern: `role="tablist"`, `role="tab"`, `aria-selected="true|false"`, `role="tabpanel"`. When Urdu is rendered, container specifies `dir="rtl"` and `lang="ur"`.

---

### 12. `TxCard`
- **Purpose:** Honest blockchain state display. Renders action name, transaction hash (only when returned by API/chain), status pill, block number, and Avalanche Snowtrace explorer link.
- **Props Signature:**
  ```typescript
  interface TxCardProps {
    action: string;
    status: "PENDING" | "CONFIRMED" | "FAILED";
    txHash?: string;
    blockNumber?: number;
    timestamp: string;
    errorMessage?: string;
    explorerBaseUrl?: string;
  }
  ```
- **States:**
  - `PENDING`: Yellow pulsating icon, text *"Broadcasting to Avalanche C-Chain..."*, no fake hash shown.
  - `CONFIRMED`: Green check icon, external link button *"View on Snowtrace"*, block number shown.
  - `FAILED`: Red alert icon, error message callout, explorer link if tx reached mempool.
- **A11y Notes:** `aria-live="polite"` announces status change from PENDING to CONFIRMED/FAILED.

---

### 13. `TxTimeline`
- **Purpose:** Visual vertical step timeline depicting the claim's historical status transitions reconstructed from on-chain `StatusChanged` events.
- **Props Signature:**
  ```typescript
  interface TimelineEvent {
    id: string;
    fromStatus: ClaimStatus;
    toStatus: ClaimStatus;
    actorRole: string;
    timestamp: string;
    reason?: string;
  }

  interface TxTimelineProps {
    events: TimelineEvent[];
    isLoading?: boolean;
  }
  ```
- **States:** Step completed, Step active, Step failed/rejected, Shimmer loading.
- **A11y Notes:** Semantic ordered list `<ol className="relative border-l">` with screen-reader step indicators.

---

### 14. `VerifyResult`
- **Purpose:** Independent cryptographic verification panel rendering either a green `VERIFIED` banner or a bold red `TAMPER MISMATCH` alert with side-by-side hash comparison.
- **Props Signature:**
  ```typescript
  interface VerifyResultProps {
    isVerified: boolean;
    storedFingerprint: string;
    computedFingerprint: string;
    onChainStatus: ClaimStatus;
    claimRef: string;
    verifiedAt: string;
  }
  ```
- **States:** Match (`VERIFIED`), Mismatch (`TAMPER MISMATCH`), Verifying (shimmer spinner).
- **A11y Notes:** `role="alert"` announces verification outcome immediately. Color is accompanied by check/cross icons and explicit textual verdict.

---

### 15. `ClaimForm`
- **Purpose:** Hospital claim submission interface with dynamic package ceiling indicator, chronology checks, and client-side SHA-256 calculation.
- **Props Signature:**
  ```typescript
  interface ClaimFormProps {
    packages: Package[];
    onSubmit: (values: ClaimCreateRequest) => Promise<void>;
    isSubmitting: boolean;
  }
  ```
- **States:** Clean form, Package selected (updates ceiling rate note), Amount exceeds ceiling (red border + submit disabled), Submitting (button spinner), Document hashing in progress.
- **A11y Notes:** All inputs have `<label htmlFor="...">`, error messages bound via `aria-describedby`, file upload provides keyboard focus.

---

### 16. `DecisionForm`
- **Purpose:** Human auditor adjudication interface. Enforces decision choice (`APPROVED`, `REJECTED`, `ESCALATED`) and reason text ($\ge 20$ chars) before launching a permanent confirmation modal.
- **Props Signature:**
  ```typescript
  interface DecisionFormProps {
    claimId: string;
    currentStatus: ClaimStatus;
    onSubmitDecision: (decision: number, reason: string) => Promise<void>;
    isSubmitting: boolean;
  }
  ```
- **States:** Default, Ineligible status (controls disabled with explanation), Valid form, Confirmation dialog open, Submitting to Avalanche.
- **A11y Notes:** Confirmation dialog is an accessible modal trapping keyboard focus with `role="alertdialog"` and `aria-labelledby`.

---

### 17. `EmptyState`
- **Purpose:** Clean, informative placeholder when tables, lists, or queries return zero items.
- **Props Signature:**
  ```typescript
  interface EmptyStateProps {
    title: string;
    description: string;
    icon?: React.ComponentType<{ className?: string }>;
    actionLabel?: string;
    onAction?: () => void;
  }
  ```
- **States:** Standard view.
- **A11y Notes:** Headings structured with `<h3>`; action rendered as accessible `<button>`.

---

### 18. `ErrorState`
- **Purpose:** Resilient error presentation when network or backend requests fail, providing a single-click retry action.
- **Props Signature:**
  ```typescript
  interface ErrorStateProps {
    title?: string;
    message: string;
    onRetry?: () => void;
  }
  ```
- **States:** Standard error, Retrying (action button shows spinner).
- **A11y Notes:** Wrapped in `role="status"` or `role="alert"`; retry button labeled clearly.

---

### 19. `Skeletons`
- **Purpose:** Layout-preserving shimmer loaders for cards, tables, gauges, and form inputs.
- **Props Signature:**
  ```typescript
  interface SkeletonProps {
    className?: string;
    count?: number;
  }
  ```
- **States:** CSS pulsating gradient animation (`animate-pulse`).
- **A11y Notes:** Marked with `aria-hidden="true"`; parent wrapper contains `<span className="sr-only">Loading content...</span>`.
