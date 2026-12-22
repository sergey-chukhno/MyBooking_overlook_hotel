"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  DollarSign,
  FileCheck2,
  Gift,
  Lock,
  RefreshCw,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react"
import { AdminLayout } from "@/components/admin/admin-layout"
import { useAuth } from "@/components/auth-provider"
import {
  BentoKpiCard,
  EnterpriseDataTable,
  StatusBadge,
  type EnterpriseColumnDef,
} from "@/components/ds"
import { ProtectedRoute } from "@/components/protected-route"
import {
  apiClient,
  authApi,
  loyaltyApi,
  type LoyaltyAccount,
  type PaginatedResponse,
  type Reservation,
  type User,
} from "@/lib/api"
import { useLocale } from "@/lib/i18n"
import { getRoleLabel, normalizeRoleForDisplay } from "@/lib/rbac"

type AuditTab = "financial" | "access" | "loyalty"

interface FinancialAuditRow {
  id: string
  roomNumber: string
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

export default function ComplianceAuditPage() {
  const { activePropertyPublicId } = useAuth()
  const { locale } = useLocale()

  const [activeTab, setActiveTab] = useState<AuditTab>("financial")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [loyaltyAccounts, setLoyaltyAccounts] = useState<LoyaltyAccount[]>([])

  const fetchAuditSnapshot = useCallback(async () => {
    setLoading(true)
    setError(null)
    let failures = 0

    try {
      const [resPage, usersList, loyaltyPage] = await Promise.all([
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
      ])

      if (failures === 3) {
        setError("Unable to load compliance audit datasets from backend.")
        return
      }

      setReservations(resPage?.content ?? [])
      setUsers(Array.isArray(usersList) ? usersList : [])
      setLoyaltyAccounts(loyaltyPage?.content ?? [])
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
    const totalLoyaltyLiability = loyaltyAccounts.reduce(
      (acc, a) => acc + Math.max(0, Number(a.balance) || 0),
      0,
    )
    const privilegedCount = users.filter((u) =>
      PRIVILEGED_ROLES.has(normalizeRoleForDisplay(u.role)),
    ).length

    return {
      grossConfirmedRevenue,
      confirmedCount: confirmed.length,
      cancelledVolume,
      cancelledCount: cancelled.length,
      totalLoyaltyLiability,
      loyaltyAccountsCount: loyaltyAccounts.length,
      privilegedCount,
      totalUsers: users.length,
    }
  }, [loyaltyAccounts, reservations, users])

  const financialRows: FinancialAuditRow[] = useMemo(
    () =>
      reservations.map((r) => ({
        id: String(r.publicId ?? r.id),
        roomNumber: String(r.roomNumber ?? r.roomId ?? "—"),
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

  const financialColumns: EnterpriseColumnDef<FinancialAuditRow>[] = useMemo(
    () => [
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
          <StatusBadge
            status={row.original.privileged ? "READ_ONLY" : "VERIFIED"}
            label={getRoleLabel(row.original.canonicalRole)}
          />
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
          <button
            type="button"
            onClick={() => void fetchAuditSnapshot()}
            className="ds-3d-card inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-foreground"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#E08E45]" />
            <span className="hidden sm:inline">
              {locale === "fr" ? "Actualiser" : "Refresh Snapshot"}
            </span>
          </button>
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
                  accent="copper"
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
                  accent="default"
                  loading={loading}
                  icon={<Gift className="h-4 w-4" />}
                />
                <BentoKpiCard
                  label={locale === "fr" ? "COMPTES PRIVILÉGIÉS" : "PRIVILEGED ACCOUNTS"}
                  value={summary.privilegedCount}
                  subtitle={`${summary.totalUsers} ${locale === "fr" ? "identités totales" : "total identities"}`}
                  accent="emerald"
                  loading={loading}
                  icon={<Users className="h-4 w-4" />}
                />
              </div>

              {/* Row 2: Audit Trail & Wave 4 SHA-256 Chain Status Panel */}
              <div className="ds-3d-card ds-fade-up rounded-[20px] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/70">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E08E45]/35 bg-[#E08E45]/12 text-[#E08E45]">
                      <FileCheck2 className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                        {locale === "fr"
                          ? "POSTURE DE CONFORMITÉ & CHAÎNE D'AUDIT SHA-256"
                          : "COMPLIANCE POSTURE & SHA-256 AUDIT CHAIN"}
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        {locale === "fr"
                          ? "Contrôles actifs en Phase 4 et module d'audit immuable planifié en Vague 4"
                          : "Active Phase 4 security invariants & scheduled Wave 4 append-only audit ledger"}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status="VERIFIED" label="Read-Only Enforced" />
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="rounded-xl border border-border/70 bg-muted/35 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold uppercase text-foreground">
                        API Write Boundary
                      </span>
                      <ShieldCheck className="h-4 w-4 text-emerald-500" />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Spring Security <code className="font-mono">@PreAuthorize</code> blocks all
                      POST/PUT/PATCH/DELETE mutations for <code className="font-mono">AUDITOR</code>.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border/70 bg-muted/35 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold uppercase text-foreground">
                        SIEM & PII Scrubbing
                      </span>
                      <Lock className="h-4 w-4 text-emerald-500" />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      ECS JSON structured logs active on Spring Boot & BFF with CRLF injection
                      blocking and automatic token/PII redaction.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#E08E45]/35 bg-[#E08E45]/8 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold uppercase text-foreground">
                        SHA-256 Audit Chain
                      </span>
                      <StatusBadge status="PENDING" label="Wave 4 Module" />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Per-property hash-chained append-only audit log table and cryptographic
                      verification endpoint scheduled for Phase 4 Wave 4.
                    </p>
                  </div>
                </div>
              </div>

              {/* Row 3: Read-Only Reconciliation Ledgers */}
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
      </AdminLayout>
    </ProtectedRoute>
  )
}
