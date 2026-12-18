# MyBooking Overlook — Dual-Mode Enterprise Design System (`DS-001`)

- **Document ID:** `DS-001`
- **Card Reference:** `P4-W3-T02` (Phase 4 — Wave 3)
- **Visual Direction Locked:** **Variant C2** (*Liquid Smoked Glass & Warm Burnished Copper* — Dark Default) + **Variant C4** (*Sculpted Porcelain-Titanium & Burnished Copper* — Light Counterpart)
- **Applies To:** Next.js `16.5.1` / React `19.3.1` Web Application & Phase 4.5 Rust + Tauri v2 Staff/Admin Desktop Workstation
- **Component Foundation:** `shadcn/ui` (Radix UI primitives), Tailwind CSS v4, `@tanstack/react-table` v9, `recharts`, `cmdk`, `vaul`, `sonner`, `next-themes`, `lucide-react`

---

## 1. Design Philosophy & Anti-"AI Slop" Engineering Rules

MyBooking Overlook combines tactile hardware precision with warm European hospitality:
1. **Variant C2 — Liquid Smoked Glass & Warm Copper (Dark Default):** Deep obsidian-midnight canvas (`#090B10`), detached floating `24px` rounded sidebar island (`#0E1118`), smoked-glass Bento cards with crisp `1px` specular top-edge bevels and layered ground shadows, raised 3D burnished-copper CTA buttons (`#E08E45` → `#C9732B`), recessed `⌘K` Command bar, and subtle warm ambient copper depth.
2. **Variant C4 — Sculpted Porcelain-Titanium & Copper (Light Counterpart):** Warm porcelain-titanium canvas (`#EFF1F5`), floating detached light sidebar (`#FCFCFD`) with sculpted graphite+copper active capsules, tactile white cards with specular top highlights and soft realistic elevation shadows, and matching raised 3D copper primary controls.

### Six Mandatory Anti-"AI Slop" Rules
1. **Zero Neon Cyan/Purple & Zero Emojis in UI Chrome:** Never use generic bright cyan/purple gradients or decorative emojis (`🏨`, `👑`, `🔒`) inside application chrome. Use `1.5px`-stroke `lucide-react` icons and the custom geometric copper Overlook tower monogram.
2. **Tactile 3D Hardware Depth (Not Flat Wireframes, Not Cartoonish Gloss):** Cards (`.ds-3d-card`), floating sidebar islands (`.ds-3d-island`), primary copper CTAs (`.ds-3d-copper-btn`), recessed search bars (`.ds-3d-recessed`), and room keycap tiles (`.ds-3d-keycap`) use physical top-edge specular highlights and multi-stop ambient shadows with smooth `prefers-reduced-motion`-safe micro-transitions.
3. **Distinctive Original Typography:** Pair **`Bricolage Grotesque`** (display & workspace headers) with **`Plus Jakarta Sans`** (clean UI body) and **`JetBrains Mono`** (`tabular-nums` for every financial metric, room number, timestamp, and SHA-256 hash prefix).
4. **Generous Sculpted Radii:** `24px` floating sidebar islands, `20px` Bento cards & data tables, `12px` buttons & tactile room keycap tiles.
5. **Honest Loading, Empty & Error States:** Never render silent fake fallback metrics. Every data view renders a clean skeleton while loading, an honest Empty State when `0` records exist, and an explicit Error Banner with retry on failure.
6. **Zero Browser Storage Security Invariant (`T-05`):** Auth/PII and locale state never touch browser storage (locale is stored strictly in React memory).

---

## 2. Dual-Mode Color Token System (`frontend/app/globals.css`)

| Semantic Token | Dark Default (Variant C2 — Smoked Glass) | Light Counterpart (Variant C4 — Titanium) | Usage |
| :--- | :--- | :--- | :--- |
| `--background` | `#090B10` | `#EFF1F5` | Page canvas |
| `--card` | `#12151D` | `#FFFFFF` | Tactile 3D Bento cards, tables, charts |
| `--popover` | `#141821` | `#FFFFFF` | Dropdowns, `⌘K` palette, Recharts tooltips |
| `--foreground` | `#F4F6FA` | `#14171F` | Primary body & heading text (WCAG AA+) |
| `--muted` | `#171B24` | `#E6E9F0` | Subtle pill/table-header surfaces |
| `--muted-foreground` | `#8F98AD` | `#5A6275` | Secondary captions & metadata |
| `--primary` | `#E08E45` | `#1B1E26` | Primary focus & brand emphasis |
| `--accent-copper` | `#E08E45` / `#F0A45D` | `#C9732B` / `#E08E45` | Burnished copper CTAs, sparklines, active capsules |
| `--border` | `rgba(255,255,255,0.08)` | `#DDE1EA` | Specular `1px` structural hairlines |
| `--sidebar` | `#0E1118` | `#FCFCFD` | Detached `24px` floating sidebar island |
| `--destructive` | `#EF4444` | `#DC2626` | Cancellations, P1 alerts, OOO rooms |

---

## 3. Typography Scale (`next/font/google`)

| Role | Font Family | Size / Weight | Usage |
| :--- | :--- | :--- | :--- |
| **Display / Workspace Header** | `Bricolage Grotesque` (`.font-display`) | `24px–32px`, `font-bold tracking-tight` | Workspace titles, brand wordmark |
| **Body / UI Controls** | `Plus Jakarta Sans` (`font-sans`) | `13px–14px`, `font-medium` | Navigation items, table cells, descriptions |
| **Eyebrow / Telemetry Label** | `JetBrains Mono` (`font-mono`) | `10px–11px`, `uppercase tracking-[0.09em]` | KPI labels, section kickers, table headers |
| **KPI Metric Figure** | `JetBrains Mono` (`font-mono tabular-nums`) | `24px–28px`, `font-bold tabular-nums` | RevPAR, ADR, Occupancy %, Room Numbers |

---

## 4. Reusable Component Primitives (`frontend/components/ds/`)

| Component | File | Purpose |
| :--- | :--- | :--- |
| **`WorkspaceShell`** | `components/ds/workspace-shell.tsx` | Detached `24px` floating collapsible sidebar island + mobile `Vaul` drawer + command header (`PropertySwitcher`, recessed `⌘K`, glowing `LIVE` pill, `EN \| FR`, Dark/Light toggle, 3D copper CTA) + Read-Only Auditor Banner. |
| **`BentoKpiCard`** | `components/ds/bento-kpi-card.tsx` | Tactile `.ds-3d-card` KPI tile with `JetBrains Mono` tabular figures, optional inline smooth SVG copper/emerald sparkline, delta pill, and loading skeleton. |
| **`FloorRoomGrid`** | `components/ds/floor-room-grid.tsx` | Floor-by-floor tactile `.ds-3d-keycap` room status heat matrix (`F1`–`F4`, `INS`/`OC`/`VD`/`OOO`) with interactive legend filtering. |
| **`EnterpriseDataTable`** | `components/ds/enterprise-data-table.tsx` | Native `@tanstack/react-table` v9 grid with recessed search, sorting, pagination, specular row hover, honest Empty State, and Error State with Retry. |
| **`StatusBadge`** | `components/ds/status-badge.tsx` | Canonical semantic hospitality status pills (7-state Room Machine `VD`/`VC`/`INS`/`OC`/`OD`/`OOO`/`OOS`, `AVAILABLE`/`OCCUPIED`, `CONFIRMED`/`PENDING`/`CANCELLED`, `P1`–`P3`, `VERIFIED`, `READ_ONLY`, `CLAWBACK`). |
| **`CommandPalette`** | `components/ds/command-palette.tsx` | `⌘K` / `Ctrl+K` quick-jump palette powered by `cmdk`, dynamically filtered by `lib/rbac.ts`. |

---

## 5. Phase 4.5 Tauri v2 Desktop Reuse Contract
All primitives under `frontend/components/ds/` and `frontend/lib/i18n.ts` must:
1. Remain pure client React + Tailwind components with **zero** Next.js-server-only imports.
2. Receive navigation/routing callbacks cleanly (defaulting to Next.js App Router while allowing Tauri WebView routing).
3. Respect `prefers-reduced-motion` and keyboard focus rings (`focus-visible:ring-2`) for desktop workstation accessibility.
