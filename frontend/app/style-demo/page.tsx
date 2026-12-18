"use client"

import { useMemo, useState } from "react"
import { useTheme } from "next-themes"
import { toast } from "sonner"
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  Activity,
  BarChart3,
  BedDouble,
  CalendarDays,
  FileCheck2,
  Grid2X2,
  Layers,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
  Wrench,
} from "lucide-react"
import {
  BentoKpiCard,
  EnterpriseDataTable,
  FloorRoomGrid,
  StatusBadge,
  WorkspaceShell,
  type EnterpriseColumnDef,
  type FloorRoomTile,
  type WorkspaceNavGroup,
} from "@/components/ds"
import { useLocale } from "@/lib/i18n"
import { getRoleLabel, type CanonicalRole } from "@/lib/rbac"

interface OperationsLedgerRow {
  room: string
  guest: string
  suite: string
  tier: string
  priority: string
  hkStatus: string
  status: string
  adrUsd: number
  eta: string
}

const YIELD_TRAJECTORY = [
  { label: "9 AM", revenue: 185000, baseline: 170000 },
  { label: "10 AM", revenue: 248000, baseline: 215000 },
  { label: "11 AM", revenue: 232000, baseline: 240000 },
  { label: "12 PM", revenue: 296000, baseline: 268000 },
  { label: "1 PM", revenue: 412850, baseline: 335000 },
  { label: "2 PM", revenue: 368000, baseline: 350000 },
  { label: "3 PM", revenue: 394000, baseline: 362000 },
  { label: "4 PM", revenue: 468000, baseline: 398000 },
]

const FLOOR_ROOMS: FloorRoomTile[] = [
  { roomNumber: "101", floor: "F1", status: "INS", suiteType: "Alpine Deluxe King" },
  { roomNumber: "102", floor: "F1", status: "OC", suiteType: "Alpine Deluxe King" },
  { roomNumber: "103", floor: "F1", status: "OC", suiteType: "Nordic Studio" },
  { roomNumber: "104", floor: "F1", status: "VD", suiteType: "Garden Suite" },
  { roomNumber: "105", floor: "F1", status: "VD", suiteType: "Garden Suite" },
  { roomNumber: "106", floor: "F1", status: "INS", suiteType: "Alpine Deluxe Twin" },
  { roomNumber: "107", floor: "F1", status: "VD", suiteType: "Nordic Studio" },
  { roomNumber: "108", floor: "F1", status: "OOO", suiteType: "Garden Villa" },
  { roomNumber: "201", floor: "F2", status: "VD", suiteType: "Executive Suite" },
  { roomNumber: "202", floor: "F2", status: "VD", suiteType: "Executive Suite" },
  { roomNumber: "203", floor: "F2", status: "VD", suiteType: "Corner King" },
  { roomNumber: "204", floor: "F2", status: "VD", suiteType: "Overlook Junior Suite" },
  { roomNumber: "205", floor: "F2", status: "INS", suiteType: "Alpine Deluxe" },
  { roomNumber: "206", floor: "F2", status: "OC", suiteType: "Panorama Suite" },
  { roomNumber: "207", floor: "F2", status: "OOO", suiteType: "Panorama Suite" },
  { roomNumber: "208", floor: "F2", status: "INS", suiteType: "Corner King" },
  { roomNumber: "301", floor: "F3", status: "INS", suiteType: "Terrace Suite" },
  { roomNumber: "302", floor: "F3", status: "VD", suiteType: "Terrace Suite" },
  { roomNumber: "303", floor: "F3", status: "INS", suiteType: "Grand Heritage" },
  { roomNumber: "304", floor: "F3", status: "OC", suiteType: "Valley Suite" },
  { roomNumber: "305", floor: "F3", status: "VD", suiteType: "VIP Corner King" },
  { roomNumber: "306", floor: "F3", status: "VD", suiteType: "Executive Suite" },
  { roomNumber: "307", floor: "F3", status: "OOO", suiteType: "Atelier Suite" },
  { roomNumber: "308", floor: "F3", status: "OOO", suiteType: "Atelier Suite" },
  { roomNumber: "401", floor: "F4", status: "INS", suiteType: "Alpine Penthouse" },
  { roomNumber: "402", floor: "F4", status: "INS", suiteType: "Grand Terrace Penthouse" },
  { roomNumber: "403", floor: "F4", status: "INS", suiteType: "Summit Residence" },
  { roomNumber: "404", floor: "F4", status: "VD", suiteType: "Presidential Overlook" },
  { roomNumber: "405", floor: "F4", status: "OC", suiteType: "Glacier Penthouse" },
  { roomNumber: "406", floor: "F4", status: "INS", suiteType: "Summit Residence" },
  { roomNumber: "407", floor: "F4", status: "VD", suiteType: "Skyline Suite" },
  { roomNumber: "408", floor: "F4", status: "OOO", suiteType: "Conservatory Penthouse" },
]

const LEDGER_ROWS: OperationsLedgerRow[] = [
  {
    room: "402",
    guest: "Charlotte Vance",
    suite: "Grand Terrace Penthouse",
    tier: "PLATINUM",
    priority: "P1",
    hkStatus: "INS",
    status: "CHECKED_IN",
    adrUsd: 640,
    eta: "14:30 CET",
  },
  {
    room: "305",
    guest: "Kieran Sterling",
    suite: "VIP Corner King",
    tier: "VIP EXECUTIVE",
    priority: "P1",
    hkStatus: "VD",
    status: "PENDING",
    adrUsd: 480,
    eta: "15:00 CET",
  },
  {
    room: "108",
    guest: "Margaux Dupont",
    suite: "Garden Villa",
    tier: "STANDARD",
    priority: "P3",
    hkStatus: "INS",
    status: "CONFIRMED",
    adrUsd: 920,
    eta: "15:45 CET",
  },
  {
    room: "204",
    guest: "Rafael Hawthorne",
    suite: "Overlook Junior Suite",
    tier: "SUITE ELITE",
    priority: "P2",
    hkStatus: "VC",
    status: "IN_PROGRESS",
    adrUsd: 550,
    eta: "16:15 CET",
  },
  {
    room: "401",
    guest: "Elena Rostova",
    suite: "Alpine Penthouse",
    tier: "PLATINUM",
    priority: "P1",
    hkStatus: "INS",
    status: "CONFIRMED",
    adrUsd: 1180,
    eta: "17:00 CET",
  },
  {
    room: "217",
    guest: "Lucas Lindberg",
    suite: "Atelier Corner Suite",
    tier: "SUITE ELITE",
    priority: "P2",
    hkStatus: "OD",
    status: "CHECKED_IN",
    adrUsd: 620,
    eta: "In-House",
  },
]

const PREVIEW_ROLES: CanonicalRole[] = [
  "SUPER_ADMIN",
  "AUDITOR",
  "HOUSEKEEPING",
  "FRONT_DESK",
  "CLIENT",
]

type TableMode = "data" | "loading" | "empty" | "error"

export default function StyleDemoPage() {
  const { resolvedTheme, setTheme } = useTheme()
  const { locale } = useLocale()
  const [previewRole, setPreviewRole] = useState<CanonicalRole>("SUPER_ADMIN")
  const [kpiLoading, setKpiLoading] = useState(false)
  const [tableMode, setTableMode] = useState<TableMode>("data")
  const [activeNav, setActiveNav] = useState("#command-deck")

  const navGroups: WorkspaceNavGroup[] = useMemo(
    () => [
      {
        label: locale === "fr" ? "Opérations" : "Command",
        items: [
          {
            id: "command-deck",
            label: locale === "fr" ? "Poste de Commande" : "Command Deck",
            href: "#command-deck",
            icon: <Activity className="h-4 w-4" />,
            onClick: () => {
              setActiveNav("#command-deck")
              document.getElementById("command-deck")?.scrollIntoView({ behavior: "smooth" })
            },
          },
          {
            id: "yield",
            label: locale === "fr" ? "Revenus & Yield" : "Revenue & Yield",
            href: "#yield",
            icon: <BarChart3 className="h-4 w-4" />,
            onClick: () => {
              setActiveNav("#yield")
              document.getElementById("yield")?.scrollIntoView({ behavior: "smooth" })
            },
          },
          {
            id: "matrix",
            label: locale === "fr" ? "Matrice Chambres" : "Room Matrix",
            href: "#yield",
            icon: <Grid2X2 className="h-4 w-4" />,
            badge: "32",
            onClick: () => {
              setActiveNav("#matrix")
              document.getElementById("yield")?.scrollIntoView({ behavior: "smooth" })
            },
          },
          {
            id: "ledger",
            label: locale === "fr" ? "Registre Arrivées" : "Operations Ledger",
            href: "#ledger",
            icon: <CalendarDays className="h-4 w-4" />,
            onClick: () => {
              setActiveNav("#ledger")
              document.getElementById("ledger")?.scrollIntoView({ behavior: "smooth" })
            },
          },
          {
            id: "badges",
            label: locale === "fr" ? "États & Badges" : "Status Machine",
            href: "#badges",
            icon: <Layers className="h-4 w-4" />,
            badge: "7",
            onClick: () => {
              setActiveNav("#badges")
              document.getElementById("badges")?.scrollIntoView({ behavior: "smooth" })
            },
          },
        ],
      },
      {
        label: locale === "fr" ? "Gouvernance" : "Governance",
        items: [
          {
            id: "guests",
            label: locale === "fr" ? "Clients & VIP" : "Guest Ledger",
            href: "#ledger",
            icon: <Users className="h-4 w-4" />,
            onClick: () => {
              setActiveNav("#guests")
              toast.info("Specimen section", {
                description: "Guest Ledger is wired to live APIs in P4-W3-T03.",
              })
            },
          },
          {
            id: "engineering",
            label: locale === "fr" ? "Maintenance" : "Engineering",
            href: "#yield",
            icon: <Wrench className="h-4 w-4" />,
            onClick: () => {
              setActiveNav("#engineering")
              toast.info("5 suites marked OOO", {
                description: "Click 'Out of Order' in the Floor Matrix to isolate them.",
              })
            },
          },
          {
            id: "audit",
            label: locale === "fr" ? "Journaux d'Audit" : "Audit Logs",
            href: "#badges",
            icon: <FileCheck2 className="h-4 w-4" />,
            onClick: () => {
              setActiveNav("#audit")
              setPreviewRole("AUDITOR")
              toast.info("Compliance Auditor Preview Active", {
                description: "Read-Only banner enabled and ⌘K filtered to audit routes.",
              })
            },
          },
        ],
      },
    ],
    [locale],
  )

  const columns: EnterpriseColumnDef<OperationsLedgerRow>[] = useMemo(
    () => [
      {
        accessorKey: "room",
        header: locale === "fr" ? "Chambre" : "Room",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-bold tracking-tight text-foreground tabular-nums">
            {row.original.room}
          </span>
        ),
      },
      {
        accessorKey: "guest",
        header: locale === "fr" ? "Client / Compte" : "Guest / Account",
        cell: ({ row }) => (
          <div>
            <p className="font-semibold text-foreground">{row.original.guest}</p>
            <p className="text-[11px] text-muted-foreground">{row.original.suite}</p>
          </div>
        ),
      },
      {
        accessorKey: "tier",
        header: locale === "fr" ? "Statut VIP" : "Tier",
        cell: ({ row }) => (
          <span className="font-mono text-[11px] font-medium tracking-wider text-muted-foreground">
            {row.original.tier}
          </span>
        ),
      },
      {
        accessorKey: "priority",
        header: locale === "fr" ? "Priorité" : "Priority",
        cell: ({ row }) => <StatusBadge status={row.original.priority} />,
      },
      {
        accessorKey: "hkStatus",
        header: locale === "fr" ? "Étages" : "HK",
        cell: ({ row }) => <StatusBadge status={row.original.hkStatus} showCode />,
      },
      {
        accessorKey: "status",
        header: locale === "fr" ? "État" : "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: "adrUsd",
        header: "ADR",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
            ${row.original.adrUsd.toLocaleString("en-US")}.00
          </span>
        ),
      },
      {
        accessorKey: "eta",
        header: locale === "fr" ? "Arrivée" : "Arrival ETA",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {row.original.eta}
          </span>
        ),
      },
    ],
    [locale],
  )

  return (
    <WorkspaceShell
      title={locale === "fr" ? "Poste de Commande · Overlook Flagship" : "Command Deck · Overlook Flagship"}
      subtitle={
        locale === "fr"
          ? "Système de Design DS-001 — Variante C2 (Sombre Verre Fumé) & C4 (Clair Titane Cuivré)"
          : "DS-001 Design System — Variant C2 (Liquid Smoked Glass Dark) & C4 (Sculpted Titanium Light)"
      }
      navGroups={navGroups}
      activeHref={activeNav}
      userName="S. Chukhno"
      userEmail="admin@overlook.hotel"
      userRole={previewRole}
      showPropertySwitcher={false}
      propertyLabel="OVLK-01 · Overlook Flagship"
      liveStatusLabel={locale === "fr" ? "EN DIRECT · 5 HÔTELS" : "LIVE · 5 PROPERTIES"}
      onNavigate={(href) => {
        toast.success(`⌘K RBAC Preview → ${href}`, {
          description: `Authorized for ${getRoleLabel(previewRole)}. Live route navigation runs when full Docker stack is active.`,
        })
      }}
      onLogout={() =>
        toast.info("Specimen logout triggered", {
          description: "In authenticated workspaces this revokes the Redis BFF & Keycloak SSO session.",
        })
      }
      headerActions={
        <button
          type="button"
          onClick={() =>
            toast.success("New Booking drawer ready", {
              description: "Raised 3D burnished copper CTA verified in active theme.",
            })
          }
          className="ds-3d-copper-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold tracking-tight"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{locale === "fr" ? "Nouvelle Résa" : "New Booking"}</span>
        </button>
      }
    >
      <div className="space-y-6 pb-10">
        {/* Top Row: 4 Tactile 3D KPI Cards with Inline Copper Sparklines */}
        <section
          id="command-deck"
          className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <BentoKpiCard
            label="REVPAR"
            value="$312.40"
            delta="+6.4%"
            deltaDirection="up"
            accent="copper"
            loading={kpiLoading}
            sparkline={[240, 268, 255, 290, 282, 315, 312]}
          />
          <BentoKpiCard
            label="ADR"
            value="$371.00"
            delta="+3.1%"
            deltaDirection="up"
            accent="copper"
            loading={kpiLoading}
            sparkline={[330, 342, 338, 360, 354, 366, 371]}
          />
          <BentoKpiCard
            label={locale === "fr" ? "OCCUPATION" : "OCCUPANCY"}
            value="84.2%"
            delta="+2.8%"
            deltaDirection="up"
            accent="copper"
            loading={kpiLoading}
            sparkline={[74, 76, 79, 78, 82, 83, 84.2]}
          />
          <BentoKpiCard
            label={locale === "fr" ? "ALERTES ACTIVES" : "ACTIVE ALERTS"}
            value="0"
            delta="NOMINAL"
            deltaDirection="neutral"
            subtitle={locale === "fr" ? "100% vérifié" : "All systems nominal"}
            accent="emerald"
            loading={kpiLoading}
            sparkline={[1, 1, 1, 1, 1, 1, 1]}
          />
        </section>

        {/* Center Asymmetrical Bento: Recharts Copper Yield Curve (58%) + Floor-by-Floor 3D Keycap Matrix (42%) */}
        <section id="yield" className="ds-fade-up grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Smooth Copper Revenue & Yield Trajectory Chart */}
          <div className="ds-3d-card relative overflow-hidden rounded-[20px] p-5 xl:col-span-7">
            {/* Subtle warm copper ambient under-glow in Dark Mode */}
            <div
              className="pointer-events-none absolute -bottom-16 left-1/2 h-44 w-80 -translate-x-1/2 rounded-full bg-[#E08E45]/12 blur-3xl dark:bg-[#E08E45]/16"
              aria-hidden="true"
            />

            <div className="relative mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                  {locale === "fr"
                    ? "TRAJECTOIRE REVENUS & YIELD"
                    : "REVENUE & YIELD TRAJECTORY"}
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {locale === "fr"
                    ? "Prévision temps réel vs référence historique"
                    : "Real-time property yield vs historical baseline"}
                </p>
              </div>
              <div className="flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#E08E45]" />
                  Actual
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3 bg-muted-foreground/60" />
                  Baseline
                </span>
              </div>
            </div>

            <div className="relative h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={YIELD_TRAJECTORY} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="copperYieldFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#E08E45" stopOpacity={0.34} />
                      <stop offset="100%" stopColor="#E08E45" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="currentColor"
                    className="text-border/70"
                  />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }}
                    className="text-muted-foreground"
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                    tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }}
                    className="text-muted-foreground"
                  />
                  <Tooltip
                    formatter={(value) => [
                      `$${Number(value ?? 0).toLocaleString("en-US")}`,
                      "Yield",
                    ]}
                    contentStyle={{
                      backgroundColor: resolvedTheme === "dark" ? "#141822" : "#FFFFFF",
                      borderColor: resolvedTheme === "dark" ? "rgba(224,142,69,0.45)" : "#DDE1EA",
                      borderRadius: "12px",
                      fontSize: "12px",
                      fontFamily: "var(--font-mono)",
                      boxShadow: "0 12px 30px -10px rgba(0,0,0,0.45)",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="baseline"
                    stroke="#8F98AD"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    fill="none"
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#E08E45"
                    strokeWidth={2.5}
                    fill="url(#copperYieldFill)"
                    activeDot={{
                      r: 6,
                      fill: "#E08E45",
                      stroke: "#FFF7ED",
                      strokeWidth: 2,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Interactive Floor-by-Floor Room Status Heat Grid (F1-F4, 101-408) */}
          <FloorRoomGrid
            className="xl:col-span-5"
            title={locale === "fr" ? "STATUT DES CHAMBRES PAR ÉTAGE" : "FLOOR-BY-FLOOR ROOM STATUS"}
            rooms={FLOOR_ROOMS}
            onSelectRoom={(room) =>
              toast.info(`Suite ${room.roomNumber} (${room.floor})`, {
                description: `${room.suiteType ?? "Suite"} · Status: ${room.status}`,
              })
            }
          />
        </section>

        {/* Bottom Operations Ledger (TanStack Table v9) */}
        <section id="ledger" className="ds-fade-up space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                {locale === "fr"
                  ? "REGISTRE DES OPÉRATIONS · ARRIVÉES & DISPATCH"
                  : "OPERATIONS LEDGER · ARRIVALS & DISPATCH"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                TanStack Table v9 — Specimen fixtures only (click headers to sort, search, or test states)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Table state preview">
              {(
                [
                  { id: "data", label: "Live Specimen" },
                  { id: "loading", label: "Loading" },
                  { id: "empty", label: "Honest Empty" },
                  { id: "error", label: "Error + Retry" },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setTableMode(mode.id)}
                  className={`rounded-xl border px-3 py-1.5 font-mono text-[11px] font-medium transition-all ${
                    tableMode === mode.id
                      ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                      : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <EnterpriseDataTable
            columns={columns}
            data={tableMode === "empty" ? [] : LEDGER_ROWS}
            loading={tableMode === "loading"}
            error={
              tableMode === "error"
                ? "Simulated 503 upstream timeout — zero fake fallback rows rendered."
                : null
            }
            onRetry={() => {
              setTableMode("data")
              toast.success("Retried table load", {
                description: "Restored specimen rows cleanly.",
              })
            }}
            pageSize={4}
            searchPlaceholder={
              locale === "fr" ? "Filtrer client, chambre, VIP..." : "Filter guest, room, tier..."
            }
            emptyTitle={
              locale === "fr" ? "Aucune arrivée dans cette vue" : "No arrivals match this property view"
            }
            emptyDescription={
              locale === "fr"
                ? "Les états vides restent strictement honnêtes."
                : "Empty states stay strictly honest and never substitute fake mock rows."
            }
          />
        </section>

        {/* Interactive DS Controls: Role RBAC Simulator, 7-State Status Machine & Theme Switcher */}
        <section id="badges" className="ds-fade-up grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="ds-3d-card rounded-[20px] p-5 lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                7-State Hospitality Room Machine & Compliance Ledger
              </h3>
              <StatusBadge status="VERIFIED" label="WCAG AA Dual-Mode" />
            </div>
            <div className="flex flex-wrap gap-2">
              {["VD", "VC", "INS", "OC", "OD", "OOO", "OOS"].map((code) => (
                <StatusBadge key={code} status={code} showCode />
              ))}
            </div>
            <div className="border-t border-border/70 pt-3.5 flex flex-wrap gap-2">
              {["CONFIRMED", "PENDING", "CANCELLED", "P1", "P2", "P3", "READ_ONLY", "CLAWBACK"].map(
                (code) => (
                  <StatusBadge key={code} status={code} />
                ),
              )}
            </div>
          </div>

          <div className="ds-3d-card rounded-[20px] p-5 lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                Interactive Controls (⌘K RBAC & Theme)
              </h3>
              <ShieldCheck className="h-4 w-4 text-[#E08E45]" />
            </div>

            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Switch simulated role to test <strong className="text-foreground">Auditor Banner</strong>{" "}
                & <strong className="text-foreground">⌘K RBAC filtering</strong>:
              </p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Role simulation">
                {PREVIEW_ROLES.map((role) => {
                  const active = previewRole === role
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setPreviewRole(role)}
                      className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-medium transition-all ${
                        active
                          ? "border-[#E08E45]/70 bg-[#E08E45]/20 text-foreground"
                          : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {getRoleLabel(role)}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-border/70 pt-3.5">
              <button
                type="button"
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                className="ds-3d-copper-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {resolvedTheme === "dark" ? "Switch to C4 Light Titanium" : "Switch to C2 Dark Glass"}
              </button>
              <button
                type="button"
                onClick={() => setKpiLoading((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/50 px-3 py-2 text-xs font-medium text-foreground hover:bg-muted transition-colors"
              >
                <BedDouble className="h-3.5 w-3.5" />
                {kpiLoading ? "Show KPIs" : "Skeletons"}
              </button>
            </div>
          </div>
        </section>
      </div>
    </WorkspaceShell>
  )
}
