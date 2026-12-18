"use client"

import { useState, type ReactNode } from "react"
import {
  columnFilteringFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFns,
  flexRender,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
  type ColumnDef,
  type PaginationState,
  type RowData,
  type SortingState,
} from "@tanstack/react-table"
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
  RefreshCw,
  Search,
} from "lucide-react"
import { useLocale } from "@/lib/i18n"
import { cn } from "@/lib/utils"

export const enterpriseTableFeatures = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  rowPaginationFeature,
  filterFns,
  sortFns,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
})

export type EnterpriseTableFeatures = typeof enterpriseTableFeatures

export type EnterpriseColumnDef<TData extends RowData, TValue = any> = ColumnDef<
  EnterpriseTableFeatures,
  TData,
  TValue
>

export interface EnterpriseDataTableProps<TData extends RowData> {
  columns: EnterpriseColumnDef<TData, any>[]
  data: TData[]
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  searchPlaceholder?: string
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: ReactNode
  toolbarActions?: ReactNode
  pageSize?: number
  className?: string
}

export function EnterpriseDataTable<TData extends RowData>({
  columns,
  data,
  loading = false,
  error = null,
  onRetry,
  searchPlaceholder,
  emptyTitle,
  emptyDescription,
  emptyAction,
  toolbarActions,
  pageSize = 8,
  className,
}: EnterpriseDataTableProps<TData>) {
  const { t } = useLocale()
  const [sorting, setSorting] = useState<SortingState>([])
  const [globalFilter, setGlobalFilter] = useState("")
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize,
  })

  const table = useTable<EnterpriseTableFeatures, TData>({
    features: enterpriseTableFeatures,
    data,
    columns,
    state: {
      sorting,
      globalFilter,
      pagination,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onPaginationChange: setPagination,
  })

  const filteredCount = table.getFilteredRowModel().rows.length
  const pageIndex = pagination.pageIndex
  const pageCount = Math.max(table.getPageCount(), 1)

  return (
    <div className={cn("ds-luminous-card overflow-hidden rounded-xl", className)}>
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-border/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={globalFilter}
            onChange={(e) => {
              setGlobalFilter(e.target.value)
              setPagination((prev) => ({ ...prev, pageIndex: 0 }))
            }}
            placeholder={searchPlaceholder ?? t("table.search")}
            aria-label={searchPlaceholder ?? t("table.search")}
            className="h-9 w-full rounded-lg border border-input bg-background/80 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/20"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {filteredCount} {filteredCount === 1 ? "record" : "records"}
          </span>
          {toolbarActions}
        </div>
      </div>

      {/* Explicit Error State (never fake fallback rows) */}
      {error ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">{t("table.error")}</p>
            <p className="max-w-md text-xs text-muted-foreground">{error}</p>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("table.retry")}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Responsive horizontal scroll container */}
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr
                    key={headerGroup.id}
                    className="border-b border-border/80 bg-muted/35 text-xs font-medium uppercase tracking-[0.06em] text-muted-foreground"
                  >
                    {headerGroup.headers.map((header) => {
                      const canSort = header.column.getCanSort()
                      const sorted = header.column.getIsSorted()
                      return (
                        <th key={header.id} className="px-4 py-3 font-medium whitespace-nowrap">
                          {header.isPlaceholder ? null : canSort ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1.5 text-left hover:text-foreground transition-colors"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {sorted === "asc" ? (
                                <ArrowUp className="h-3.5 w-3.5 text-foreground" aria-hidden="true" />
                              ) : sorted === "desc" ? (
                                <ArrowDown className="h-3.5 w-3.5 text-foreground" aria-hidden="true" />
                              ) : (
                                <ArrowUpDown className="h-3.5 w-3.5 opacity-45" aria-hidden="true" />
                              )}
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </th>
                      )
                    })}
                  </tr>
                ))}
              </thead>

              <tbody className="divide-y divide-border/60">
                {loading ? (
                  Array.from({ length: Math.min(pageSize, 5) }).map((_, rowIdx) => (
                    <tr key={`skeleton-${rowIdx}`} aria-busy="true">
                      {columns.map((_, colIdx) => (
                        <td key={`skeleton-${rowIdx}-${colIdx}`} className="px-4 py-3.5">
                          <div className="h-4 w-full max-w-[140px] animate-pulse rounded bg-muted" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length} className="px-6 py-12 text-center">
                      <div className="flex flex-col items-center justify-center gap-2.5">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-muted/50 text-muted-foreground">
                          <Inbox className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <p className="text-sm font-medium text-foreground">
                          {emptyTitle ?? t("table.empty")}
                        </p>
                        {emptyDescription && (
                          <p className="max-w-sm text-xs text-muted-foreground">{emptyDescription}</p>
                        )}
                        {emptyAction && <div className="mt-1">{emptyAction}</div>}
                      </div>
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-muted/35 transition-colors duration-100"
                    >
                      {row.getAllCells().map((cell) => (
                        <td key={cell.id} className="px-4 py-3 align-middle text-foreground">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {!loading && filteredCount > 0 && (
            <div className="flex items-center justify-between gap-3 border-t border-border/80 px-4 py-3 text-xs text-muted-foreground">
              <span className="font-mono tabular-nums">
                {t("table.showing")} {pageIndex + 1} {t("table.of")} {pageCount}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => table.previousPage()}
                  disabled={!table.getCanPreviousPage()}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:pointer-events-none disabled:opacity-45 transition-colors"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("table.previous")}
                </button>
                <button
                  type="button"
                  onClick={() => table.nextPage()}
                  disabled={!table.getCanNextPage()}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:pointer-events-none disabled:opacity-45 transition-colors"
                >
                  {t("table.next")}
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
