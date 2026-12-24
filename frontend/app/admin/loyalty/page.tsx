"use client"

import { useState, useEffect, useMemo } from "react"
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { AdminLayout } from "@/components/admin/admin-layout"
import { BentoKpiCard, DsChartTooltip, getSemanticChartColor } from "@/components/ds"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { 
  ArrowLeft, 
  Star, 
  TrendingUp, 
  Award, 
  Download, 
  Plus, 
  Minus, 
  Search,
  Filter,
  Users,
  DollarSign
} from "lucide-react"
import Link from "next/link"
import { loyaltyApi } from "@/lib/api"
import { downloadCsvFile } from "@/lib/csv-export"
import type { LoyaltyAccount, LoyaltyTransaction } from "@/lib/api"
import { toast } from "sonner"
import { ProtectedRoute } from "@/components/protected-route"

export default function AdminLoyaltyPage() {
  return (
    <ProtectedRoute requiredRole="ADMIN">
      <AdminLoyaltyContent />
    </ProtectedRoute>
  )
}

function AdminLoyaltyContent() {
  const [accounts, setAccounts] = useState<LoyaltyAccount[]>([])
  const [transactions, setTransactions] = useState<LoyaltyTransaction[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedType, setSelectedType] = useState("all")
  const [selectedPeriod, setSelectedPeriod] = useState("all")

  useEffect(() => {
    const fetchLoyaltyData = async () => {
      try {
        setLoading(true)
        // Fetch all loyalty accounts
        const accountsResponse = await loyaltyApi.getAllAccounts()
        setAccounts(accountsResponse.content || [])
        
        // Fetch all transactions
        const transactionsResponse = await loyaltyApi.getAllTransactions()
        setTransactions(transactionsResponse.content || [])
      } catch (error) {
        console.error('Failed to fetch loyalty data:', error)
        toast.error("Failed to load loyalty data")
        setAccounts([])
        setTransactions([])
      } finally {
        setLoading(false)
      }
    }

    fetchLoyaltyData()
  }, [])

  const filteredAccounts = accounts.filter(account => 
    account.userName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    account.userEmail.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const filteredTransactions = transactions.filter(transaction => {
    if (selectedType !== "all" && transaction.type !== selectedType) {
      return false
    }
    if (selectedPeriod !== "all") {
      const transactionDate = new Date(transaction.createdAt)
      const now = new Date()
      
      switch (selectedPeriod) {
        case "week":
          const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
          return transactionDate >= weekAgo
        case "month":
          const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
          return transactionDate >= monthAgo
        case "quarter":
          const quarterAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
          return transactionDate >= quarterAgo
        default:
          return true
      }
    }
    return true
  })

  const getTransactionIcon = (type: string) => {
    switch (type) {
      case "EARN":
        return <Plus className="h-4 w-4 text-green-600" />
      case "REDEEM":
        return <Minus className="h-4 w-4 text-red-600" />
      default:
        return <Star className="h-4 w-4" />
    }
  }

  const getTransactionBadge = (type: string) => {
    switch (type) {
      case "EARN":
        return <Badge variant="default" className="bg-green-100 text-green-800">Earned</Badge>
      case "REDEEM":
        return <Badge variant="destructive">Redeemed</Badge>
      default:
        return <Badge variant="secondary">{type}</Badge>
    }
  }

  const totalPointsEarned = transactions
    .filter(t => t.type === "EARN")
    .reduce((sum, t) => sum + t.points, 0)

  const totalPointsRedeemed = transactions
    .filter(t => t.type === "REDEEM")
    .reduce((sum, t) => sum + Math.abs(t.points), 0)

  const totalPointsClawback = transactions
    .filter(t => t.type === "CLAWBACK")
    .reduce((sum, t) => sum + Math.abs(t.points), 0)

  const activeAccounts = accounts.filter(account => account.balance > 0).length

  const pointsFlowData = useMemo(
    () => [
      { name: "Earned", points: totalPointsEarned, color: getSemanticChartColor("EARNED", 1) },
      { name: "Redeemed", points: totalPointsRedeemed, color: getSemanticChartColor("REDEEMED", 0) },
      { name: "Clawback", points: totalPointsClawback, color: getSemanticChartColor("CLAWBACK", 5) },
    ],
    [totalPointsClawback, totalPointsEarned, totalPointsRedeemed],
  )

  const handleExportLoyaltyCsv = () => {
    if (filteredAccounts.length === 0 && filteredTransactions.length === 0) {
      toast.info("No loyalty records to export")
      return
    }
    const headers = ["Section", "Account/User", "Email", "Type/Status", "Points", "Date"]
    const rows: Array<Array<string | number>> = [
      ...filteredAccounts.map((a) => [
        "ACCOUNT",
        a.userName,
        a.userEmail,
        "ACTIVE_BALANCE",
        a.balance,
        (a.updatedAt ?? a.createdAt ?? "").slice(0, 10),
      ]),
      ...filteredTransactions.map((t) => [
        "TRANSACTION",
        t.userName,
        t.userEmail,
        t.type,
        t.points,
        (t.createdAt ?? "").slice(0, 10),
      ]),
    ]
    downloadCsvFile("mybooking-loyalty-ledger.csv", headers, rows)
    toast.success(`Exported ${rows.length} loyalty rows to CSV`)
  }

  return (
    <AdminLayout
      title="Loyalty Management"
      subtitle="Client points liability, transaction flows, and clawback reconciliation"
      headerActions={
        <button
          type="button"
          onClick={handleExportLoyaltyCsv}
          className="ds-3d-copper-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Export CSV</span>
        </button>
      }
    >
      <div className="space-y-6">
        {/* Overview KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <BentoKpiCard
            label="TOTAL ACCOUNTS"
            value={accounts.length}
            accent="default"
            loading={loading}
            icon={<Users className="h-4 w-4" />}
          />
          <BentoKpiCard
            label="POINTS EARNED"
            value={totalPointsEarned.toLocaleString()}
            accent="emerald"
            loading={loading}
            icon={<TrendingUp className="h-4 w-4" />}
          />
          <BentoKpiCard
            label="POINTS REDEEMED"
            value={totalPointsRedeemed.toLocaleString()}
            accent="copper"
            loading={loading}
            icon={<Award className="h-4 w-4" />}
          />
          <BentoKpiCard
            label="ACTIVE ACCOUNTS"
            value={activeAccounts}
            subtitle={totalPointsClawback > 0 ? `${totalPointsClawback.toLocaleString()} pts clawed back` : "0 clawbacks"}
            accent="default"
            loading={loading}
            icon={<Star className="h-4 w-4" />}
          />
        </div>

        {/* Live Points Flow Chart */}
        {!loading && transactions.length > 0 && (
          <div className="ds-3d-card rounded-[20px] p-5">
            <h2 className="mb-3 font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
              LOYALTY POINTS FLOW (EARN · REDEEM · CLAWBACK)
            </h2>
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pointsFlowData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border/70" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                  <Tooltip
                    cursor={false}
                    content={<DsChartTooltip valueFormatter={(v) => `${v.toLocaleString("en-US")} pts`} hideZero />}
                  />
                  <Bar
                    dataKey="points"
                    maxBarSize={40}
                    radius={[8, 8, 0, 0]}
                    activeBar={{ fillOpacity: 1, stroke: "#FFF7ED", strokeWidth: 1 }}
                  >
                    {pointsFlowData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

      <Tabs defaultValue="accounts" className="space-y-6">
        <TabsList>
          <TabsTrigger value="accounts">Client Accounts</TabsTrigger>
          <TabsTrigger value="transactions">All Transactions</TabsTrigger>
        </TabsList>

        <TabsContent value="accounts" className="space-y-6">
          {/* Search and Filters */}
          <div className="flex gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by name or email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
          </div>

          {/* Accounts List */}
          <Card>
            <CardHeader>
              <CardTitle>Client Loyalty Accounts</CardTitle>
              <CardDescription>
                {filteredAccounts.length} accounts found
              </CardDescription>
            </CardHeader>
            <CardContent>
              {filteredAccounts.length === 0 ? (
                <div className="text-center py-8">
                  <Users className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <h3 className="text-lg font-semibold">No accounts found</h3>
                  <p className="text-muted-foreground">No loyalty accounts match your search criteria.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredAccounts.map((account) => (
                    <div key={account.id} className="flex items-center justify-between p-4 border rounded-lg">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                          <span className="text-sm font-semibold text-primary">
                            {account.userName.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div>
                          <p className="font-medium">{account.userName}</p>
                          <p className="text-sm text-muted-foreground">{account.userEmail}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-6">
                        <div className="text-right">
                          <p className="text-sm text-muted-foreground">Current Balance</p>
                          <p className="text-lg font-semibold text-primary">{account.balance.toLocaleString()} points</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm text-muted-foreground">Account ID</p>
                          <p className="text-sm font-medium">#{account.id}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm text-muted-foreground">Created</p>
                          <p className="text-sm font-medium">{new Date(account.createdAt).toLocaleDateString()}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="transactions" className="space-y-6">
          {/* Filters */}
          <div className="flex gap-4">
            <Select value={selectedType} onValueChange={setSelectedType}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Filter by Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Transactions</SelectItem>
                <SelectItem value="EARN">Earned Points</SelectItem>
                <SelectItem value="REDEEM">Redeemed Points</SelectItem>
              </SelectContent>
            </Select>

            <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Filter by Period" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Time</SelectItem>
                <SelectItem value="week">This Week</SelectItem>
                <SelectItem value="month">This Month</SelectItem>
                <SelectItem value="quarter">This Quarter</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Transactions List */}
          <Card>
            <CardHeader>
              <CardTitle>All Transactions</CardTitle>
              <CardDescription>
                {filteredTransactions.length} transactions found
              </CardDescription>
            </CardHeader>
            <CardContent>
              {filteredTransactions.length === 0 ? (
                <div className="text-center py-8">
                  <Star className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <h3 className="text-lg font-semibold">No transactions found</h3>
                  <p className="text-muted-foreground">No transactions match your filter criteria.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredTransactions.map((transaction) => (
                    <div key={transaction.id} className="flex items-center justify-between p-4 border rounded-lg">
                      <div className="flex items-center gap-3">
                        {getTransactionIcon(transaction.type)}
                        <div>
                          <p className="font-medium">{transaction.type === "EARN" ? "Points Earned" : "Points Redeemed"}</p>
                          <p className="text-sm text-muted-foreground">
                            Client: {transaction.userName} ({transaction.userEmail})
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {new Date(transaction.createdAt).toLocaleDateString()} at{" "}
                            {new Date(transaction.createdAt).toLocaleTimeString()}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {getTransactionBadge(transaction.type)}
                        <div className="text-right">
                          <p className={`font-semibold ${
                            transaction.type === "EARN" ? "text-green-600" : "text-red-600"
                          }`}>
                            {transaction.type === "EARN" ? "+" : "-"}{Math.abs(transaction.points)}
                          </p>
                          <p className="text-sm text-muted-foreground">points</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      </div>
    </AdminLayout>
  )
}
