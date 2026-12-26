"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  ArrowRight,
  Award,
  Download,
  Gift,
  Minus,
  Plus,
  RotateCcw,
  TrendingUp,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { GuestPortalShell, StatusBadge } from "@/components/ds"
import { ProtectedRoute } from "@/components/protected-route"
import { loyaltyApi, type LoyaltyAccount, type LoyaltyTransaction } from "@/lib/api"
import { downloadCsvFile } from "@/lib/csv-export"

const PERIOD_DAYS: Record<string, number> = {
  month: 30,
  quarter: 90,
  year: 365,
}

export default function MyLoyaltyPage() {
  const [loyaltyAccount, setLoyaltyAccount] = useState<LoyaltyAccount | null>(null)
  const [transactions, setTransactions] = useState<LoyaltyTransaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedPeriod, setSelectedPeriod] = useState("all")
  const [selectedType, setSelectedType] = useState("all")

  useEffect(() => {
    let active = true
    const fetchLoyaltyData = async () => {
      try {
        setLoading(true)
        setError(null)
        const [account, txPage] = await Promise.all([
          loyaltyApi.getAccount(),
          loyaltyApi.getTransactions(),
        ])
        if (!active) return
        setLoyaltyAccount(account)
        setTransactions(txPage.content || [])
      } catch (err) {
        console.error("Failed to fetch loyalty data:", err)
        if (active) {
          setError("Unable to load your loyalty ledger right now.")
          setLoyaltyAccount(null)
          setTransactions([])
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void fetchLoyaltyData()
    return () => {
      active = false
    }
  }, [])

  const filteredTransactions = useMemo(() => {
    const now = Date.now()
    const days = PERIOD_DAYS[selectedPeriod]
    return transactions.filter((tx) => {
      if (selectedType !== "all" && tx.type !== selectedType) return false
      if (days) {
        const txTime = new Date(tx.createdAt).getTime()
        if (Number.isFinite(txTime) && now - txTime > days * 24 * 60 * 60 * 1000) {
          return false
        }
      }
      return true
    })
  }, [transactions, selectedPeriod, selectedType])

  const netEarned = Math.max(
    0,
    transactions
      .filter((t) => t.type === "EARN")
      .reduce((sum, t) => sum + Math.abs(t.points), 0) -
      transactions
        .filter((t) => t.type === "CLAWBACK")
        .reduce((sum, t) => sum + Math.abs(t.points), 0),
  )

  const totalRedeemed = Math.max(
    0,
    transactions
      .filter((t) => t.type === "REDEEM")
      .reduce((sum, t) => sum + Math.abs(t.points), 0) -
      transactions
        .filter((t) => t.type === "REFUND")
        .reduce((sum, t) => sum + Math.abs(t.points), 0),
  )

  const handleExportCsv = () => {
    if (filteredTransactions.length === 0) {
      toast.info("No transactions to export for the selected filters.")
      return
    }
    downloadCsvFile(
      "overlook-loyalty-history.csv",
      ["Date", "Type", "Points", "Reference"],
      filteredTransactions.map((tx) => [
        new Date(tx.createdAt).toISOString(),
        tx.type,
        tx.type === "EARN" || tx.type === "REFUND"
          ? Math.abs(tx.points)
          : -Math.abs(tx.points),
        tx.publicId ?? tx.id ?? "",
      ]),
    )
    toast.success("Loyalty history exported to CSV.")
  }

  const getIcon = (type: string) => {
    if (type === "EARN") return <Plus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
    if (type === "REFUND") return <RotateCcw className="h-4 w-4 text-sky-600 dark:text-sky-400" />
    if (type === "CLAWBACK") return <RotateCcw className="h-4 w-4 text-rose-600 dark:text-rose-400" />
    return <Minus className="h-4 w-4 text-amber-600 dark:text-amber-400" />
  }

  return (
    <ProtectedRoute>
      <GuestPortalShell>
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-copper)]">
                Overlook Rewards
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
                Loyalty Ledger
              </h1>
              <p className="text-sm text-muted-foreground">
                Track every earned point, cancellation clawback, and stay redemption
              </p>
            </div>
            <Button
              variant="outline"
              onClick={handleExportCsv}
              className="rounded-xl shrink-0"
              disabled={loading || filteredTransactions.length === 0}
            >
              <Download className="h-4 w-4 mr-2" />
              Export CSV
            </Button>
          </div>

          {error && (
            <div className="ds-3d-card rounded-[22px] p-8 text-center text-sm text-destructive">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="ds-3d-card h-28 rounded-[22px] animate-pulse bg-muted/60" />
              ))}
            </div>
          ) : loyaltyAccount ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="ds-3d-card rounded-[22px] p-6 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Current Balance
                  </span>
                  <Gift className="h-4 w-4 text-[var(--accent-copper)]" />
                </div>
                <p className="font-mono text-3xl font-bold tabular-nums text-foreground">
                  {loyaltyAccount.balance.toLocaleString()}
                  <span className="ml-1.5 text-sm font-medium text-muted-foreground">pts</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Worth{" "}
                  <span className="font-mono tabular-nums text-foreground">
                    ${(loyaltyAccount.balance * 0.01).toFixed(2)}
                  </span>{" "}
                  toward your next stay
                </p>
              </div>

              <div className="ds-3d-card rounded-[22px] p-6 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Net Points Earned
                  </span>
                  <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <p className="font-mono text-3xl font-bold tabular-nums text-foreground">
                  {netEarned.toLocaleString()}
                </p>
                <p className="text-xs text-muted-foreground">
                  Earned points minus cancellation clawbacks
                </p>
              </div>

              <div className="ds-3d-card rounded-[22px] p-6 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Total Redeemed
                  </span>
                  <Award className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                </div>
                <p className="font-mono text-3xl font-bold tabular-nums text-foreground">
                  {totalRedeemed.toLocaleString()}
                </p>
                <p className="text-xs text-muted-foreground">
                  Applied directly to confirmed reservations
                </p>
              </div>
            </div>
          ) : (
            <div className="ds-3d-card rounded-[24px] p-12 text-center space-y-3">
              <Gift className="h-10 w-10 mx-auto text-muted-foreground" />
              <h2 className="font-display text-xl font-bold text-foreground">No Loyalty Account Yet</h2>
              <p className="text-sm text-muted-foreground">
                Book your first stay to open your rewards ledger automatically.
              </p>
              <Button asChild className="rounded-xl ds-3d-copper-btn border-0 font-semibold">
                <Link href="/rooms">Explore Suites</Link>
              </Button>
            </div>
          )}

          <Tabs defaultValue="transactions" className="space-y-5">
            <TabsList className="rounded-2xl bg-muted/60 p-1">
              <TabsTrigger value="transactions" className="rounded-xl">
                Transaction History
              </TabsTrigger>
              <TabsTrigger value="redemption" className="rounded-xl">
                How Redemption Works
              </TabsTrigger>
            </TabsList>

            <TabsContent value="transactions" className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
                  <SelectTrigger className="w-44 rounded-xl bg-card">
                    <SelectValue placeholder="Period" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Time</SelectItem>
                    <SelectItem value="month">Last 30 Days</SelectItem>
                    <SelectItem value="quarter">Last 90 Days</SelectItem>
                    <SelectItem value="year">Last Year</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={selectedType} onValueChange={setSelectedType}>
                  <SelectTrigger className="w-48 rounded-xl bg-card">
                    <SelectValue placeholder="Transaction type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Transactions</SelectItem>
                    <SelectItem value="EARN">Earned</SelectItem>
                    <SelectItem value="REDEEM">Redeemed</SelectItem>
                    <SelectItem value="REFUND">Refunded</SelectItem>
                    <SelectItem value="CLAWBACK">Clawback</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="ds-3d-card rounded-[22px] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-foreground">Activity</h2>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {filteredTransactions.length} entries
                  </span>
                </div>

                {filteredTransactions.length === 0 ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    No loyalty transactions match the selected filters.
                  </div>
                ) : (
                  <div className="divide-y divide-border/70">
                    {filteredTransactions.map((tx) => (
                      <div
                        key={tx.publicId ?? tx.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-9 w-9 rounded-full bg-muted flex items-center justify-center shrink-0">
                            {getIcon(tx.type)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground truncate">
                              {tx.type === "EARN"
                                ? "Points Earned"
                                : tx.type === "REFUND"
                                  ? "Points Refunded (Cancellation)"
                                  : tx.type === "CLAWBACK"
                                    ? "Points Clawed Back (Cancellation)"
                                    : "Points Redeemed"}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {new Date(tx.createdAt).toLocaleString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <StatusBadge status={tx.type} />
                          <span
                            className={`font-mono text-base font-bold tabular-nums min-w-[72px] text-right ${
                              tx.type === "EARN"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : tx.type === "REFUND"
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {tx.type === "EARN" || tx.type === "REFUND" ? "+" : "-"}
                            {Math.abs(tx.points).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="redemption">
              <div className="ds-3d-card rounded-[22px] p-6 space-y-4">
                <h2 className="font-display text-xl font-bold text-foreground">
                  Redeem Points Directly at Booking
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                  <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-1">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-copper)]">
                      Conversion Rate
                    </p>
                    <p className="font-mono text-xl font-bold text-foreground tabular-nums">1 pt = $0.01</p>
                    <p className="text-xs text-muted-foreground">
                      100 points take $1.00 directly off your suite total.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-1">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-copper)]">
                      Per-Stay Cap
                    </p>
                    <p className="font-mono text-xl font-bold text-foreground tabular-nums">10,000 pts</p>
                    <p className="text-xs text-muted-foreground">
                      Maximum points redeemable per reservation, up to the stay total.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-1">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-copper)]">
                      Cancellation Safety
                    </p>
                    <p className="font-mono text-xl font-bold text-foreground">Auto-Reconciled</p>
                    <p className="text-xs text-muted-foreground">
                      Cancelled stays record an auditable clawback entry automatically.
                    </p>
                  </div>
                </div>
                <Button asChild className="rounded-xl ds-3d-copper-btn border-0 font-semibold">
                  <Link href="/rooms">
                    Book a Suite &amp; Redeem
                    <ArrowRight className="h-4 w-4 ml-2" />
                  </Link>
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </GuestPortalShell>
    </ProtectedRoute>
  )
}
