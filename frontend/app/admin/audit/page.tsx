"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  DollarSign,
  Download,
  FileCheck2,
  Gift,
  PieChart as PieChartIcon,
  RefreshCw,
  ShieldAlert,
  Users,
  X,
  XCircle,
} from "lucide-react"
import { AdminLayout } from "@/components/admin/admin-layout"
import { useAuth } from "@/components/auth-provider"
import {
  BentoKpiCard,
  DS_CHART_PALETTE,
  DsChartTooltip,
  DsDonutLegend,
  EnterpriseDataTable,
  StatusBadge,
  getSemanticChartColor,
  type EnterpriseColumnDef,
} from "@/components/ds"
import { ProtectedRoute } from "@/components/protected-route"
import {
  apiClient,
  authApi,
  loyaltyApi,
  type LoyaltyAccount,
  type LoyaltyTransaction,
  type PaginatedResponse,
  type Reservation,
  type User,
} from "@/lib/api"
import { downloadCsvFile } from "@/lib/csv-export"
import { useLocale } from "@/lib/i18n"
import { getRoleBadgeClass, getRoleLabel, normalizeRoleForDisplay } from "@/lib/rbac"

type AuditTab = "financial" | "access" | "loyalty"
type GovernanceChartView = "identity" | "loyalty"
type ExportPreset = "all" | "7d" | "30d" | "90d" | "custom"

interface FinancialAuditRow {
  id: string
  roomNumber: string
  roomType: string
  guest: string
  checkIn: string
  checkOut: string
  status: string
  totalPrice: number
}

interface AccessAuditRow {
  id: string
  fullName: string
  email: string
  canonicalRole: string
  privileged: boolean
  createdAt: string
}

interface LoyaltyAuditRow {
  id: string
  userName: string
  userEmail: string
  balance: number
  updatedAt: string
}

const PRIVILEGED_ROLES = new Set(["SUPER_ADMIN", "PROPERTY_MANAGER", "AUDITOR"])
const VOID_RATE_THRESHOLD_PCT = 25
const PRIVILEGED_RATIO_THRESHOLD_PCT = 40

export default function ComplianceAuditPage() {
  const { activePropertyPublicId } = useAuth()
  const { locale } = useLocale()

  const [activeTab, setActiveTab] = useState<AuditTab>("financial")
  const [govChartView, setGovChartView] = useState<GovernanceChartView>("identity")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [snapshotAt, setSnapshotAt] = useState<Date | null>(null)
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [loyaltyAccounts, setLoyaltyAccounts] = useState<LoyaltyAccount[]>([])
  const [loyaltyTransactions, setLoyaltyTransactions] = useState<LoyaltyTransaction[]>([])

  // Parametrized CSV Audit Export Modal State
  const [showExportModal, setShowExportModal] = useState(false)
  const [exportDatasets, setExportDatasets] = useState({
    financial: true,
    access: true,
    loyalty: true,
  })
  const [exportPreset, setExportPreset] = useState<ExportPreset>("all")
  const [customFrom, setCustomFrom] = useState("")
  const [customTo, setCustomTo] = useState("")

  const fetchAuditSnapshot = useCallback(async () => {
    setLoading(true)
    setError(null)
    let failures = 0

    try {
      const [resPage, usersList, loyaltyPage, txPage] = await Promise.all([
        apiClient
          .get<PaginatedResponse<Reservation>>("/admin/reservations?page=0&size=250")
          .catch(() => {
            failures += 1
            return { content: [] as Reservation[] }
          }),
        authApi.getAllUsers().catch(() => {
          failures += 1
          return [] as User[]
        }),
        loyaltyApi.getAllAccounts().catch(() => {
          failures += 1
          return { content: [] as LoyaltyAccount[] }
        }),
        loyaltyApi.getAllTransactions().catch(() => {
          failures += 1
          return { content: [] as LoyaltyTransaction[] }
        }),
      ])

      if (failures === 4) {
        setError("Unable to load compliance audit datasets from backend.")
        return
      }

      setReservations(resPage?.content ?? [])
      setUsers(Array.isArray(usersList) ? usersList : [])
      setLoyaltyAccounts(loyaltyPage?.content ?? [])
      setLoyaltyTransactions(txPage?.content ?? [])
      setSnapshotAt(new Date())
    } catch {
      setError("Failed to synchronize compliance audit snapshot.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchAuditSnapshot()
  }, [fetchAuditSnapshot, activePropertyPublicId])

  const summary = useMemo(() => {
    const confirmed = reservations.filter((r) => r.status === "CONFIRMED")
    const cancelled = reservations.filter((r) => r.status === "CANCELLED")
    const grossConfirmedRevenue = confirmed.reduce((acc, r) => acc + (Number(r.totalPrice) || 0), 0)
    const cancelledVolume = cancelled.reduce((acc, r) => acc + (Number(r.totalPrice) || 0), 0)
    const totalBookingVolume = grossConfirmedRevenue + cancelledVolume
    const voidRatioPct =
      totalBookingVolume > 0 ? (cancelledVolume / totalBookingVolume) * 100 : 0

    const totalLoyaltyLiability = loyaltyAccounts.reduce(
      (acc, a) => acc + Math.max(0, Number(a.balance) || 0),
      0,
    )

    const superAdminCount = users.filter(
      (u) => normalizeRoleForDisplay(u.role) === "SUPER_ADMIN",
    ).length
    const propertyManagerCount = users.filter(
      (u) => normalizeRoleForDisplay(u.role) === "PROPERTY_MANAGER",
    ).length
    const auditorCount = users.filter((u) => normalizeRoleForDisplay(u.role) === "AUDITOR").length
    const privilegedCount = superAdminCount + propertyManagerCount + auditorCount
    const clientCount = users.filter((u) => normalizeRoleForDisplay(u.role) === "CLIENT").length
    const staffCount = Math.max(0, users.length - privilegedCount - clientCount)
    const privilegedRatioPct = users.length > 0 ? (privilegedCount / users.length) * 100 : 0

    const earnPoints = loyaltyTransactions
      .filter((t) => t.type === "EARN")
      .reduce((acc, t) => acc + Math.max(0, Number(t.points) || 0), 0)
    const redeemPoints = loyaltyTransactions
      .filter((t) => t.type === "REDEEM")
      .reduce((acc, t) => acc + Math.abs(Number(t.points) || 0), 0)
    const clawbackTransactions = loyaltyTransactions.filter((t) => t.type === "CLAWBACK")
    const clawbackPoints = clawbackTransactions.reduce(
      (acc, t) => acc + Math.abs(Number(t.points) || 0),
      0,
    )
    const clawbackReconciled = cancelled.length === 0 || clawbackTransactions.length > 0

    return {
      grossConfirmedRevenue,
      confirmedCount: confirmed.length,
      cancelledVolume,
      cancelledCount: cancelled.length,
      voidRatioPct,
      totalLoyaltyLiability,
      loyaltyAccountsCount: loyaltyAccounts.length,
      superAdminCount,
      propertyManagerCount,
      auditorCount,
      privilegedCount,
      staffCount,
      clientCount,
      privilegedRatioPct,
      totalUsers: users.length,
      earnPoints,
      redeemPoints,
      clawbackPoints,
      clawbackTxCount: clawbackTransactions.length,
      clawbackReconciled,
    }
  }, [loyaltyAccounts, loyaltyTransactions, reservations, users])

  // Visual Chart 1: Revenue vs. Void + Confirmed Revenue by Suite Category (multi-color)
  const financialBreakdownChart = useMemo(() => {
    const items: Array<{ label: string; amount: number; fill: string }> = [
      {
        label: locale === "fr" ? "Confirmés" : "Confirmed Revenue",
        amount: Number(summary.grossConfirmedRevenue.toFixed(2)),
        fill: getSemanticChartColor("CONFIRMED REVENUE", 1),
      },
      {
        label: locale === "fr" ? "Annulés / Voids" : "Cancelled / Voided",
        amount: Number(summary.cancelledVolume.toFixed(2)),
        fill: getSemanticChartColor("CANCELLED / VOIDED", 5),
      },
    ]

    const bySuite = new Map<string, number>()
    for (const r of reservations) {
      if (r.status !== "CONFIRMED") continue
      const key = String(r.roomType || "STANDARD").trim().toUpperCase()
      bySuite.set(key, (bySuite.get(key) ?? 0) + (Number(r.totalPrice) || 0))
    }

    let paletteOffset = 2
    for (const [suiteType, amount] of Array.from(bySuite.entries())) {
      items.push({
        label: suiteType,
        amount: Number(amount.toFixed(2)),
        fill: DS_CHART_PALETTE[paletteOffset % DS_CHART_PALETTE.length],
      })
      paletteOffset += 1
    }

    return items
  }, [locale, reservations, summary.cancelledVolume, summary.grossConfirmedRevenue])

  // Visual Chart 2A: Identity Privilege Tier Mix Donut
  const identityTierData = useMemo(
    () =>
      [
        {
          name: locale === "fr" ? "Privilégiés" : "Privileged Roles",
          value: summary.privilegedCount,
          color: getSemanticChartColor("PRIVILEGED ROLES", 3),
        },
        {
          name: locale === "fr" ? "Personnel" : "Operational Staff",
          value: summary.staffCount,
          color: getSemanticChartColor("OPERATIONAL STAFF", 2),
        },
        {
          name: locale === "fr" ? "Clients" : "Guest Clients",
          value: summary.clientCount,
          color: getSemanticChartColor("GUEST CLIENTS", 1),
        },
      ].filter((item) => item.value > 0),
    [locale, summary.clientCount, summary.privilegedCount, summary.staffCount],
  )

  // Visual Chart 2B: Loyalty Flow Bar Chart
  const loyaltyFlowData = useMemo(
    () => [
      {
        name: locale === "fr" ? "Acquis" : "Earned",
        points: summary.earnPoints,
        fill: getSemanticChartColor("EARNED", 1),
      },
      {
        name: locale === "fr" ? "Utilisés" : "Redeemed",
        points: summary.redeemPoints,
        fill: getSemanticChartColor("REDEEMED", 0),
      },
      {
        name: "Clawback",
        points: summary.clawbackPoints,
        fill: getSemanticChartColor("CLAWBACK", 5),
      },
    ],
    [locale, summary.clawbackPoints, summary.earnPoints, summary.redeemPoints],
  )

  const financialRows: FinancialAuditRow[] = useMemo(
    () =>
      reservations.map((r) => ({
        id: String(r.publicId ?? r.id ?? "").slice(0, 8).toUpperCase(),
        roomNumber: String(r.roomNumber ?? r.roomId ?? "—"),
        roomType: String(r.roomType ?? "—"),
        guest: r.clientName ?? r.clientEmail ?? `Client #${r.clientId ?? "—"}`,
        checkIn: (r.checkIn ?? "").slice(0, 10) || "—",
        checkOut: (r.checkOut ?? "").slice(0, 10) || "—",
        status: r.status ?? "PENDING",
        totalPrice: Number(r.totalPrice) || 0,
      })),
    [reservations],
  )

  const accessRows: AccessAuditRow[] = useMemo(
    () =>
      users.map((u) => {
        const canonical = normalizeRoleForDisplay(u.role)
        return {
          id: String(u.publicId ?? u.id),
          fullName: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.email,
          email: u.email,
          canonicalRole: canonical,
          privileged: PRIVILEGED_ROLES.has(canonical),
          createdAt: (u.createdAt ?? "").slice(0, 10) || "—",
        }
      }),
    [users],
  )

  const loyaltyRows: LoyaltyAuditRow[] = useMemo(
    () =>
      loyaltyAccounts.map((a) => ({
        id: String(a.publicId ?? a.id),
        userName: a.userName || "—",
        userEmail: a.userEmail || "—",
        balance: Number(a.balance) || 0,
        updatedAt: (a.updatedAt ?? a.createdAt ?? "").slice(0, 10) || "—",
      })),
    [loyaltyAccounts],
  )

  const handleRunParametrizedExport = () => {
    const selectedAny = exportDatasets.financial || exportDatasets.access || exportDatasets.loyalty
    if (!selectedAny) {
      toast.error(
        locale === "fr"
          ? "Sélectionnez au moins un jeu de données."
          : "Select at least one dataset to export.",
      )
      return
    }

    const now = new Date()
    let fromDate: Date | null = null
    let toDate: Date | null = null
    if (exportPreset === "7d") {
      fromDate = new Date(now.getTime() - 7 * 86_400_000)
    } else if (exportPreset === "30d") {
      fromDate = new Date(now.getTime() - 30 * 86_400_000)
    } else if (exportPreset === "90d") {
      fromDate = new Date(now.getTime() - 90 * 86_400_000)
    } else if (exportPreset === "custom") {
      if (customFrom) fromDate = new Date(customFrom)
      if (customTo) {
        toDate = new Date(customTo)
        toDate.setHours(23, 59, 59, 999)
      }
    }

    const inRange = (iso?: string) => {
      if (!fromDate && !toDate) return true
      if (!iso) return false
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return false
      if (fromDate && d < fromDate) return false
      if (toDate && d > toDate) return false
      return true
    }

    const headers = [
      "Dataset",
      "Reference / ID",
      "Party / Identity",
      "Detail / Role / Type",
      "Status / Tier",
      "Amount / Points",
      "Date",
    ]
    const rows: Array<Array<string | number>> = []

    if (exportDatasets.financial) {
      for (const r of reservations.filter((item) => inRange(item.checkIn || item.createdAt))) {
        rows.push([
          "FINANCIAL_RESERVATION",
          String(r.publicId ?? r.id ?? "").slice(0, 8).toUpperCase(),
          r.clientName || r.clientEmail || "—",
          `Room ${r.roomNumber} (${r.roomType})`,
          r.status,
          `${Number(r.totalPrice) || 0} ${r.currency || "USD"}`,
          (r.checkIn ?? "").slice(0, 10),
        ])
      }
    }

    if (exportDatasets.access) {
      for (const u of users.filter((item) => inRange(item.createdAt))) {
        const canonical = normalizeRoleForDisplay(u.role)
        rows.push([
          "ACCESS_IDENTITY",
          String(u.publicId ?? u.id ?? "").slice(0, 8).toUpperCase(),
          `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.email,
          getRoleLabel(canonical),
          PRIVILEGED_ROLES.has(canonical) ? "PRIVILEGED" : "STANDARD",
          "",
          (u.createdAt ?? "").slice(0, 10),
        ])
      }
    }

    if (exportDatasets.loyalty) {
      for (const a of loyaltyAccounts.filter((item) => inRange(item.updatedAt || item.createdAt))) {
        rows.push([
          "LOYALTY_ACCOUNT",
          String(a.publicId ?? a.id ?? "").slice(0, 8).toUpperCase(),
          `${a.userName} (${a.userEmail})`,
          "ACTIVE_BALANCE",
          a.balance > 0 ? "POSITIVE_LIABILITY" : "ZERO",
          `${a.balance} pts`,
          (a.updatedAt ?? a.createdAt ?? "").slice(0, 10),
        ])
      }
      for (const t of loyaltyTransactions.filter((item) => inRange(item.createdAt))) {
        rows.push([
          "LOYALTY_TRANSACTION",
          String(t.publicId ?? t.id ?? "").slice(0, 8).toUpperCase(),
          `${t.userName} (${t.userEmail})`,
          t.type,
          t.type === "CLAWBACK" ? "REVERSAL" : "LEDGER_ENTRY",
          `${t.points} pts`,
          (t.createdAt ?? "").slice(0, 10),
        ])
      }
    }

    const periodTag =
      exportPreset === "custom"
        ? `${customFrom || "start"}-to-${customTo || "now"}`
        : exportPreset
    downloadCsvFile(`mybooking-compliance-audit-${periodTag}.csv`, headers, rows)
    toast.success(
      locale === "fr"
        ? `Rapport CSV exporté (${rows.length} lignes).`
        : `Compliance audit CSV exported (${rows.length} records).`,
    )
    setShowExportModal(false)
  }

  const financialColumns: EnterpriseColumnDef<FinancialAuditRow>[] = useMemo(
    () => [
      {
        accessorKey: "id",
        header: locale === "fr" ? "Référence" : "Reference",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            #{row.original.id}
          </span>
        ),
      },
      {
        accessorKey: "roomNumber",
        header: locale === "fr" ? "Chambre" : "Room",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-bold tabular-nums">#{row.original.roomNumber}</span>
        ),
      },
      { accessorKey: "guest", header: locale === "fr" ? "Client" : "Guest" },
      {
        accessorKey: "checkIn",
        header: locale === "fr" ? "Arrivée" : "Check-In",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {row.original.checkIn}
          </span>
        ),
      },
      {
        accessorKey: "checkOut",
        header: locale === "fr" ? "Départ" : "Check-Out",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {row.original.checkOut}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: locale === "fr" ? "Statut" : "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: "totalPrice",
        header: locale === "fr" ? "Montant (USD)" : "Amount (USD)",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums">
            ${row.original.totalPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
        ),
      },
    ],
    [locale],
  )

  const accessColumns: EnterpriseColumnDef<AccessAuditRow>[] = useMemo(
    () => [
      {
        accessorKey: "fullName",
        header: locale === "fr" ? "Identité" : "Identity",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-foreground">{row.original.fullName}</p>
            <p className="font-mono text-[11px] text-muted-foreground">{row.original.email}</p>
          </div>
        ),
      },
      {
        accessorKey: "canonicalRole",
        header: locale === "fr" ? "Rôle Canonique" : "Canonical Role",
        cell: ({ row }) => (
          <span
            className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] ${getRoleBadgeClass(
              row.original.canonicalRole,
            )}`}
          >
            {getRoleLabel(row.original.canonicalRole)}
          </span>
        ),
      },
      {
        accessorKey: "privileged",
        header: locale === "fr" ? "Niveau" : "Scope Tier",
        cell: ({ row }) =>
          row.original.privileged ? (
            <StatusBadge status="P1" label={locale === "fr" ? "Privilégié" : "Privileged"} />
          ) : (
            <StatusBadge status="P3" label="Standard" />
          ),
      },
      {
        accessorKey: "createdAt",
        header: locale === "fr" ? "Créé le" : "Provisioned",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {row.original.createdAt}
          </span>
        ),
      },
    ],
    [locale],
  )

  const loyaltyColumns: EnterpriseColumnDef<LoyaltyAuditRow>[] = useMemo(
    () => [
      {
        accessorKey: "userName",
        header: locale === "fr" ? "Titulaire" : "Account Holder",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-foreground">{row.original.userName}</p>
            <p className="font-mono text-[11px] text-muted-foreground">{row.original.userEmail}</p>
          </div>
        ),
      },
      {
        accessorKey: "balance",
        header: locale === "fr" ? "Solde Points" : "Points Liability",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums">
            {row.original.balance.toLocaleString("en-US")} pts
          </span>
        ),
      },
      {
        accessorKey: "updatedAt",
        header: locale === "fr" ? "Dernière MAJ" : "Last Updated",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {row.original.updatedAt}
          </span>
        ),
      },
    ],
    [locale],
  )

  const voidControlExceeded = summary.voidRatioPct > VOID_RATE_THRESHOLD_PCT
  const sodControlExceeded = summary.privilegedRatioPct > PRIVILEGED_RATIO_THRESHOLD_PCT

  return (
    <ProtectedRoute requiredRole="ADMIN">
      <AdminLayout
        title={
          locale === "fr"
            ? "Console d'Audit & Conformité Financière"
            : "Compliance & Financial Audit Console"
        }
        subtitle={
          locale === "fr"
            ? "Inspection lecture seule multi-établissements — aucune action de modification autorisée"
            : "Cross-property read-only inspection — zero operational write controls"
        }
        headerActions={
          <div className="flex items-center gap-2.5">
            {snapshotAt && (
              <span
                className="hidden font-mono text-[11px] text-muted-foreground tabular-nums md:inline"
                title={snapshotAt.toISOString()}
              >
                {locale === "fr" ? "Instantané" : "Snapshot"}{" "}
                {snapshotAt.toLocaleTimeString(locale === "fr" ? "fr-FR" : "en-US", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
            )}
            <button
              type="button"
              onClick={() => void fetchAuditSnapshot()}
              disabled={loading}
              className="ds-3d-card inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-foreground disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#E08E45] ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">
                {locale === "fr" ? "Actualiser" : "Refresh"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="ds-3d-copper-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {locale === "fr" ? "Exporter Rapport" : "Export Audit Report"}
              </span>
            </button>
          </div>
        }
      >
        <div className="space-y-6">
          {error ? (
            <div
              role="alert"
              className="ds-3d-card flex flex-col items-center justify-center gap-3 rounded-[20px] p-10 text-center"
            >
              <AlertCircle className="h-6 w-6 text-rose-500" />
              <p className="text-sm font-semibold text-foreground">{error}</p>
              <button
                type="button"
                onClick={() => void fetchAuditSnapshot()}
                className="ds-3d-copper-btn rounded-xl px-4 py-2 text-xs font-semibold"
              >
                {locale === "fr" ? "Réessayer" : "Retry"}
              </button>
            </div>
          ) : (
            <>
              {/* Row 1: 4 Compliance & Financial Audit KPIs */}
              <div className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <BentoKpiCard
                  label={locale === "fr" ? "REVENUS CONFIRMÉS BRUTS" : "GROSS CONFIRMED REVENUE"}
                  value={`$${summary.grossConfirmedRevenue.toLocaleString("en-US", { minimumFractionDigits: 2 })}`}
                  subtitle={`${summary.confirmedCount} ${locale === "fr" ? "réservations confirmées" : "confirmed stays"}`}
                  accent="emerald"
                  loading={loading}
                  icon={<DollarSign className="h-4 w-4" />}
                />
                <BentoKpiCard
                  label={locale === "fr" ? "VOLUME ANNULÉ / CLAWBACK" : "CANCELLED / VOIDED VOLUME"}
                  value={`$${summary.cancelledVolume.toLocaleString("en-US", { minimumFractionDigits: 2 })}`}
                  subtitle={`${summary.cancelledCount} ${locale === "fr" ? "annulations enregistrées" : "cancelled records"}`}
                  accent="rose"
                  loading={loading}
                  icon={<XCircle className="h-4 w-4" />}
                />
                <BentoKpiCard
                  label={locale === "fr" ? "PASSIF FIDÉLITÉ ACTIF" : "ACTIVE LOYALTY LIABILITY"}
                  value={`${summary.totalLoyaltyLiability.toLocaleString("en-US")} pts`}
                  subtitle={`${summary.loyaltyAccountsCount} ${locale === "fr" ? "comptes actifs" : "ledger accounts"}`}
                  accent="copper"
                  loading={loading}
                  icon={<Gift className="h-4 w-4" />}
                />
                <BentoKpiCard
                  label={locale === "fr" ? "COMPTES PRIVILÉGIÉS" : "PRIVILEGED ACCOUNTS"}
                  value={summary.privilegedCount}
                  subtitle={`${summary.totalUsers} ${locale === "fr" ? "identités totales" : "total identities"}`}
                  accent="default"
                  loading={loading}
                  icon={<Users className="h-4 w-4" />}
                />
              </div>

              {/* Row 2: Dual Multi-Color Visual Audit Analytics */}
              <div className="ds-fade-up grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="ds-3d-card rounded-[20px] p-5 lg:col-span-7">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                        {locale === "fr"
                          ? "VENTILATION REVENUS CONFIRMÉS & ANNULATIONS"
                          : "FINANCIAL REVENUE & VOID BREAKDOWN"}
                      </h2>
                      <p className="text-[11px] text-muted-foreground">
                        {locale === "fr"
                          ? "Comparaison des revenus confirmés, pertes d'annulation et catégories"
                          : "Confirmed revenue vs. voided volume and suite-category earnings"}
                      </p>
                    </div>
                    <BarChart3 className="h-4 w-4 text-[#E08E45]" />
                  </div>
                  {loading ? (
                    <div className="h-[230px] w-full animate-pulse rounded-xl bg-muted/60" />
                  ) : (
                    <div className="h-[230px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={financialBreakdownChart}
                          margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
                        >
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
                            tick={{
                              fill: "currentColor",
                              fontSize: 10,
                              fontFamily: "var(--font-mono)",
                            }}
                            className="text-muted-foreground"
                          />
                          <YAxis
                            tickLine={false}
                            axisLine={false}
                            tick={{
                              fill: "currentColor",
                              fontSize: 10,
                              fontFamily: "var(--font-mono)",
                            }}
                            className="text-muted-foreground"
                          />
                          <Tooltip
                            cursor={false}
                            content={
                              <DsChartTooltip
                                valueFormatter={(v) =>
                                  `$${v.toLocaleString("en-US", { minimumFractionDigits: 2 })}`
                                }
                                hideZero
                              />
                            }
                          />
                          <Bar
                            dataKey="amount"
                            maxBarSize={42}
                            radius={[8, 8, 0, 0]}
                            activeBar={{ fillOpacity: 1, stroke: "#FFF7ED", strokeWidth: 1 }}
                          >
                            {financialBreakdownChart.map((entry) => (
                              <Cell key={entry.label} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="ds-3d-card flex flex-col justify-between rounded-[20px] p-5 lg:col-span-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PieChartIcon className="h-4 w-4 text-[#E08E45]" />
                      <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                        {govChartView === "identity"
                          ? locale === "fr"
                            ? "GOUVERNANCE IDENTITÉS"
                            : "IDENTITY PRIVILEGE MIX"
                          : locale === "fr"
                            ? "FLUX FIDÉLITÉ"
                            : "LOYALTY POINTS FLOW"}
                      </h2>
                    </div>
                    <div className="flex gap-1 rounded-lg border border-border bg-muted/40 p-0.5">
                      {(["identity", "loyalty"] as const).map((view) => (
                        <button
                          key={view}
                          type="button"
                          onClick={() => setGovChartView(view)}
                          className={`rounded-md px-2 py-1 font-mono text-[10px] font-semibold uppercase transition-colors ${
                            govChartView === view
                              ? "bg-[#E08E45]/20 text-foreground"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {view === "identity" ? "Roles" : "Loyalty"}
                        </button>
                      ))}
                    </div>
                  </div>

                  {loading ? (
                    <div className="h-[205px] w-full animate-pulse rounded-xl bg-muted/60" />
                  ) : govChartView === "identity" ? (
                    identityTierData.length === 0 ? (
                      <p className="py-16 text-center text-xs text-muted-foreground">
                        No identity records found.
                      </p>
                    ) : (
                      <div>
                        <div className="h-[175px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={identityTierData}
                                dataKey="value"
                                nameKey="name"
                                cx="50%"
                                cy="50%"
                                innerRadius={48}
                                outerRadius={74}
                                paddingAngle={3}
                                stroke="none"
                              >
                                {identityTierData.map((entry) => (
                                  <Cell key={entry.name} fill={entry.color} />
                                ))}
                              </Pie>
                              <Tooltip
                                content={
                                  <DsChartTooltip
                                    valueFormatter={(v) =>
                                      `${v} ${v === 1 ? "identity" : "identities"}`
                                    }
                                  />
                                }
                              />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                        <DsDonutLegend items={identityTierData} />
                      </div>
                    )
                  ) : (
                    <div className="h-[215px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={loyaltyFlowData}
                          margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke="currentColor"
                            className="text-border/70"
                          />
                          <XAxis
                            dataKey="name"
                            tickLine={false}
                            axisLine={false}
                            tick={{
                              fill: "currentColor",
                              fontSize: 10,
                              fontFamily: "var(--font-mono)",
                            }}
                            className="text-muted-foreground"
                          />
                          <YAxis
                            tickLine={false}
                            axisLine={false}
                            tick={{
                              fill: "currentColor",
                              fontSize: 10,
                              fontFamily: "var(--font-mono)",
                            }}
                            className="text-muted-foreground"
                          />
                          <Tooltip
                            cursor={false}
                            content={
                              <DsChartTooltip
                                valueFormatter={(v) => `${v.toLocaleString("en-US")} pts`}
                                hideZero
                              />
                            }
                          />
                          <Bar
                            dataKey="points"
                            maxBarSize={38}
                            radius={[8, 8, 0, 0]}
                            activeBar={{ fillOpacity: 1, stroke: "#FFF7ED", strokeWidth: 1 }}
                          >
                            {loyaltyFlowData.map((entry) => (
                              <Cell key={entry.name} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 3: Business Audit Control Checks (live DB metrics) */}
              <div className="ds-3d-card ds-fade-up rounded-[20px] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/70">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E08E45]/35 bg-[#E08E45]/12 text-[#E08E45]">
                      <FileCheck2 className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                        {locale === "fr"
                          ? "CONTRÔLES D'AUDIT FINANCIER & GOUVERNANCE"
                          : "FINANCIAL & GOVERNANCE AUDIT CONTROLS"}
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        {locale === "fr"
                          ? "Vérifications en temps réel calculées depuis les journaux financiers et d'accès (chaîne SHA-256 immuable prévue en Vague 4)"
                          : "Live anomaly & reconciliation checks derived from booking, identity, and loyalty ledgers (immutable SHA-256 chain activates in Wave 4)"}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status="VERIFIED" label="Read-Only Audit" />
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                  {/* Control 1: Cancellation & Void Variance */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      voidControlExceeded
                        ? "border-rose-500/35 bg-rose-500/8"
                        : "border-emerald-500/30 bg-emerald-500/5"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase text-foreground">
                        {locale === "fr" ? "Variance Annulations" : "Void Variance Control"}
                      </span>
                      {voidControlExceeded ? (
                        <ShieldAlert className="h-4 w-4 text-rose-500" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      )}
                    </div>
                    <p className="font-mono text-lg font-bold text-foreground tabular-nums">
                      {summary.voidRatioPct.toFixed(1)}%{" "}
                      <span className="text-[11px] font-normal text-muted-foreground">
                        / {VOID_RATE_THRESHOLD_PCT}% policy
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {summary.cancelledCount} cancelled stay(s) totaling $
                      {summary.cancelledVolume.toLocaleString("en-US", { minimumFractionDigits: 2 })}{" "}
                      — {voidControlExceeded ? "Review required." : "Within policy threshold."}
                    </p>
                  </div>

                  {/* Control 2: Segregation of Duties */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      sodControlExceeded
                        ? "border-amber-500/35 bg-amber-500/8"
                        : "border-emerald-500/30 bg-emerald-500/5"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase text-foreground">
                        {locale === "fr" ? "Séparation des Tâches" : "Segregation of Duties"}
                      </span>
                      {sodControlExceeded ? (
                        <ShieldAlert className="h-4 w-4 text-amber-500" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      )}
                    </div>
                    <p className="font-mono text-lg font-bold text-foreground tabular-nums">
                      {summary.privilegedRatioPct.toFixed(1)}%{" "}
                      <span className="text-[11px] font-normal text-muted-foreground">
                        privileged ({summary.privilegedCount}/{summary.totalUsers})
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {summary.superAdminCount} Super Admin, {summary.propertyManagerCount} Property
                      Mgr, {summary.auditorCount} Auditor.
                    </p>
                  </div>

                  {/* Control 3: Loyalty Clawback Reconciliation */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      summary.clawbackReconciled
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-rose-500/35 bg-rose-500/8"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase text-foreground">
                        {locale === "fr" ? "Rapprochement Clawback" : "Clawback Reconciliation"}
                      </span>
                      {summary.clawbackReconciled ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-rose-500" />
                      )}
                    </div>
                    <p className="font-mono text-lg font-bold text-foreground tabular-nums">
                      {summary.clawbackTxCount}{" "}
                      <span className="text-[11px] font-normal text-muted-foreground">
                        clawback(s) · {summary.cancelledCount} cancelled
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {summary.clawbackPoints.toLocaleString("en-US")} pts clawed back · Net
                      liability {summary.totalLoyaltyLiability.toLocaleString("en-US")} pts.
                    </p>
                  </div>
                </div>
              </div>

              {/* Row 4: Read-Only Reconciliation Ledgers */}
              <div className="ds-fade-up space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Audit ledgers">
                    {(
                      [
                        {
                          id: "financial",
                          label:
                            locale === "fr"
                              ? `Réconciliation Financière (${financialRows.length})`
                              : `Financial Reconciliation (${financialRows.length})`,
                        },
                        {
                          id: "access",
                          label:
                            locale === "fr"
                              ? `Revue des Accès & Rôles (${accessRows.length})`
                              : `Access & Role Review (${accessRows.length})`,
                        },
                        {
                          id: "loyalty",
                          label:
                            locale === "fr"
                              ? `Passif Fidélité (${loyaltyRows.length})`
                              : `Loyalty Liability (${loyaltyRows.length})`,
                        },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`rounded-xl border px-3.5 py-2 font-mono text-xs font-medium transition-all ${
                          activeTab === tab.id
                            ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                            : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {activeTab === "financial" && (
                  <EnterpriseDataTable
                    columns={financialColumns}
                    data={financialRows}
                    loading={loading}
                    pageSize={8}
                    searchPlaceholder={
                      locale === "fr"
                        ? "Filtrer par client, chambre, statut..."
                        : "Filter by guest, room, status..."
                    }
                    emptyTitle={
                      locale === "fr"
                        ? "Aucune transaction de réservation"
                        : "No reservation transactions recorded"
                    }
                  />
                )}

                {activeTab === "access" && (
                  <EnterpriseDataTable
                    columns={accessColumns}
                    data={accessRows}
                    loading={loading}
                    pageSize={8}
                    searchPlaceholder={
                      locale === "fr"
                        ? "Filtrer par email, nom, rôle..."
                        : "Filter by email, identity, role..."
                    }
                    emptyTitle={
                      locale === "fr" ? "Aucun compte utilisateur" : "No user identities found"
                    }
                  />
                )}

                {activeTab === "loyalty" && (
                  <EnterpriseDataTable
                    columns={loyaltyColumns}
                    data={loyaltyRows}
                    loading={loading}
                    pageSize={8}
                    searchPlaceholder={
                      locale === "fr"
                        ? "Filtrer par titulaire ou email..."
                        : "Filter by account holder or email..."
                    }
                    emptyTitle={
                      locale === "fr"
                        ? "Aucun compte fidélité actif"
                        : "No loyalty accounts found"
                    }
                  />
                )}
              </div>
            </>
          )}
        </div>

        {/* Parametrized CSV Audit Export Modal */}
        {showExportModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Export Compliance Audit Report"
          >
            <div className="ds-3d-card w-full max-w-md rounded-[22px] p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-foreground">
                    {locale === "fr"
                      ? "Export Paramétré (CSV)"
                      : "Parametrized Audit Export (CSV)"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {locale === "fr"
                      ? "Sélectionnez les registres et la période à inclure."
                      : "Select datasets and reporting period for your RFC-4180 CSV export."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  aria-label="Close export modal"
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {locale === "fr" ? "Jeux de données" : "Included Datasets"}
                </p>
                {(
                  [
                    {
                      key: "financial",
                      label: locale === "fr" ? "Réconciliation Financière" : "Financial Reconciliation (Reservations)",
                      count: reservations.length,
                    },
                    {
                      key: "access",
                      label: locale === "fr" ? "Revue des Accès & Rôles" : "Access & Role Review (Identities)",
                      count: users.length,
                    },
                    {
                      key: "loyalty",
                      label: locale === "fr" ? "Passif Fidélité & Transactions" : "Loyalty Liability (Accounts & Transactions)",
                      count: loyaltyAccounts.length + loyaltyTransactions.length,
                    },
                  ] as const
                ).map((ds) => (
                  <label
                    key={ds.key}
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-border bg-muted/30 px-3 py-2.5 text-xs"
                  >
                    <span className="flex items-center gap-2.5 text-foreground font-medium">
                      <input
                        type="checkbox"
                        checked={exportDatasets[ds.key]}
                        onChange={(e) =>
                          setExportDatasets((prev) => ({
                            ...prev,
                            [ds.key]: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-[#E08E45]"
                      />
                      {ds.label}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {ds.count}
                    </span>
                  </label>
                ))}
              </div>

              <div className="space-y-2">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {locale === "fr" ? "Période" : "Time Period"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(["all", "7d", "30d", "90d", "custom"] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setExportPreset(preset)}
                      className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold uppercase transition-colors ${
                        exportPreset === preset
                          ? "border-[#E08E45]/60 bg-[#E08E45]/20 text-foreground"
                          : "border-border bg-muted/30 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {preset === "all" ? "All Time" : preset}
                    </button>
                  ))}
                </div>
                {exportPreset === "custom" && (
                  <div className="mt-2 grid grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <span className="text-[11px] text-muted-foreground">From</span>
                      <input
                        type="date"
                        value={customFrom}
                        onChange={(e) => setCustomFrom(e.target.value)}
                        className="ds-3d-recessed h-9 w-full rounded-xl px-2.5 text-xs text-foreground"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-muted-foreground">To</span>
                      <input
                        type="date"
                        value={customTo}
                        onChange={(e) => setCustomTo(e.target.value)}
                        className="ds-3d-recessed h-9 w-full rounded-xl px-2.5 text-xs text-foreground"
                      />
                    </label>
                  </div>
                )}
              </div>

              <p className="rounded-xl border border-[#E08E45]/25 bg-[#E08E45]/8 px-3 py-2 text-[11px] text-muted-foreground">
                {locale === "fr"
                  ? "Les rapports PDF chiffrés SSE-KMS, filigranés et signés numériquement (Step-Up MFA LoA2) sont planifiés pour la Phase 11."
                  : "SSE-KMS encrypted, dynamically watermarked, digitally signed PDF compliance reports (LoA 2 Step-Up MFA) are scheduled for Phase 11."}
              </p>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
                >
                  {locale === "fr" ? "Annuler" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={handleRunParametrizedExport}
                  className="ds-3d-copper-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  {locale === "fr" ? "Télécharger CSV" : "Download CSV"}
                </button>
              </div>
            </div>
          </div>
        )}
      </AdminLayout>
    </ProtectedRoute>
  )
}
