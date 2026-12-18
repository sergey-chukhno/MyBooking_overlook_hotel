# MyBooking Overlook — Dual-Mode Enterprise Design System (`DS-001`)

- **Document ID:** `DS-001`
- **Card Reference:** `P4-W3-T02` (Phase 4 — Wave 3)
- **Applies To:** Next.js `16.5.1` / React `19.3.1` Web Application & Phase 4.5 Rust + Tauri v2 Staff/Admin Desktop Workstation
- **Component Foundation:** `shadcn/ui` (Radix UI primitives), Tailwind CSS v4, `@tanstack/react-table` v8, `recharts`, `cmdk`, `vaul`, `sonner`, `next-themes`, `lucide-react`

---

## 1. Design Philosophy & Anti-"AI Slop" Engineering Rules

MyBooking Overlook serves two distinct audiences from one unified token engine:
1. **Luxury Hospitality Client Mode (Light Default):** Warm, editorial, calm 5-star hotel atmosphere inspired by flagship mountain resorts (warm alabaster surfaces, deep obsidian ink, brushed champagne-gold accents, crisp `1px` stone hairlines).
2. **High-Craft Enterprise Operations & Control-Room Mode (Light & Dark):** Layered, high-precision operational workspaces inspired by modern sleek dashboards (subtle luminous hairline borders, Bento KPI grids, sortable TanStack data tables, `⌘K` keyboard navigation, and tabular monospace alignment for financials, room numbers, and SHA-256 audit hashes).

### Six Mandatory Anti-"AI Slop" Rules
1. **Zero Neon Cyan/Purple & Zero Emojis in UI Chrome:** Never use generic bright cyan/purple gradients or decorative emojis (`🏨`, `👑`, `🔒`) inside application chrome. Use `1.5px`-stroke `lucide-react` icons only.
2. **Restrained 3-Surface + 1-Accent Palette:** Maintain strict surface hierarchy (`background` → `card` → `muted`/`popover`) and reserve the accent (`champagne gold`) for primary focus, active indicators, and high-value highlights.
3. **Tabular Monospace Numerals (`font-mono tabular-nums`):** Every monetary value, occupancy percentage, room number, timestamp, and SHA-256 hash prefix must render in `Geist Mono` with `tabular-nums` so table columns align vertically to the pixel.
4. **Crisp Hairline Geometry:** Use `6px–8px` radii (`--radius: 0.5rem`) and `1px` hairline borders (`border-border`) with subtle top-edge sheen in dark mode (`.ds-luminous-card`) instead of heavy drop-shadow boxes.
5. **Honest Loading, Empty & Error States:** Never render silent fake fallback metrics. Every data view must render a clean skeleton while loading, an honest Empty State when `0` records exist, and an explicit Error Banner with retry on failure.
6. **Zero Browser Storage Security Invariant (`T-05`):** Theme/locale state must never touch `localStorage` or `sessionStorage` with auth/PII data (locale is stored strictly in React memory).

---

## 2. Dual-Mode Color Token System (`frontend/app/globals.css`)

| Semantic Token | Light Mode (Alabaster Luxury) | Dark Mode (Obsidian Control Room) | Usage |
| :--- | :--- | :--- | :--- |
| `--background` | `#FAF8F5` | `#090D16` | Page canvas |
| `--card` | `#FFFFFF` | `#111827` | Elevated Bento cards, tables, modals |
| `--popover` | `#FFFFFF` | `#0F172A` | Dropdowns, `⌘K` palette, tooltips |
| `--foreground` | `#0F172A` | `#F1F5F9` | Primary body & heading text (WCAG AA+) |
| `--muted` | `#F2EFE9` | `#161F30` | Subtle pill/table-header surfaces |
| `--muted-foreground` | `#5C6470` | `#94A3B8` | Secondary captions & labels |
| `--primary` | `#0F172A` | `#D4A853` | Primary CTA buttons & active rings |
| `--primary-foreground` | `#FAF8F5` | `#090D16` | Text on primary buttons |
| `--accent` | `#B8924A` | `#D4A853` | Brushed champagne gold highlight |
| `--border` | `#E6E1D8` | `#1E293B` | `1px` structural hairlines |
| `--sidebar` | `#111827` | `#060911` | High-contrast anchored operational sidebar |
| `--sidebar-foreground` | `#F8FAFC` | `#E2E8F0` | Sidebar navigation labels |
| `--destructive` | `#DC2626` | `#EF4444` | Cancellations, P1 alerts, irreversible actions |

---

## 3. Typography Scale

| Role | Font Family | Size / Weight | Usage |
| :--- | :--- | :--- | :--- |
| **Eyebrow / Table Header** | `Geist Sans` | `11px–12px`, `font-medium`, `uppercase tracking-wider` | Section kickers, table column headers |
| **Body / Cell** | `Geist Sans` | `14px`, `font-normal` | Default UI text, descriptions, form labels |
| **Section Heading** | `Geist Sans` | `18px–20px`, `font-semibold tracking-tight` | Panel & card titles |
| **KPI Metric Figure** | `Geist Mono` | `24px–28px`, `font-semibold tabular-nums` | RevPAR, ADR, Occupancy %, Active Counts |
| **Luxury Guest Display** | `Georgia` / Editorial Serif (`.font-editorial`) | `28px–36px`, `font-normal tracking-tight` | Guest Portal suite hero headings |

---

## 4. Reusable Component Primitives (`frontend/components/ds/`)

| Component | File | Purpose |
| :--- | :--- | :--- |
| **`WorkspaceShell`** | `components/ds/workspace-shell.tsx` | Unified collapsible desktop sidebar + mobile `Vaul` drawer + top bar (`PropertySwitcher`, `⌘K`, Theme toggle, `EN`/`FR` switcher, User menu & Logout) with zero horizontal overflow. |
| **`BentoKpiCard`** | `components/ds/bento-kpi-card.tsx` | Layered Bento KPI card with luminous hairline border, `tabular-nums` metric value, delta pill, icon slot, and skeleton state. |
| **`EnterpriseDataTable`** | `components/ds/enterprise-data-table.tsx` | Headless `@tanstack/react-table` v8 grid with sorting, search filter, pagination, honest Empty State, and Error State. |
| **`StatusBadge`** | `components/ds/status-badge.tsx` | Canonical semantic hospitality status pills (7-state Room Machine `VD`/`VC`/`INS`/`OC`/`OD`/`OOO`/`OOS`, `AVAILABLE`/`OCCUPIED`, `CONFIRMED`/`PENDING`/`CANCELLED`, `P1`–`P3`, `VERIFIED`). |
| **`CommandPalette`** | `components/ds/command-palette.tsx` | `⌘K` / `Ctrl+K` quick-jump palette powered by `cmdk`, dynamically filtered by `lib/rbac.ts`. |

---

## 5. Phase 4.5 Tauri v2 Desktop Reuse Contract
All primitives under `frontend/components/ds/` and `frontend/lib/i18n.ts` must:
1. Remain pure client React + Tailwind components with **zero** Next.js-server-only imports.
2. Receive navigation/routing callbacks cleanly (defaulting to Next.js App Router while allowing Tauri WebView routing).
3. Respect `prefers-reduced-motion` and keyboard focus rings (`focus-visible:ring-2`) for desktop workstation accessibility.
