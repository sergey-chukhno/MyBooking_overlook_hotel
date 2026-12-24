/**
 * Safe RFC-4180 CSV serialization & download helper with spreadsheet
 * formula-injection neutralization (OWASP CSV Injection defense).
 */

const FORMULA_PREFIX_PATTERN = /^[=+\-@\t\r]/

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return ""
  }
  let text = String(value)
  if (FORMULA_PREFIX_PATTERN.test(text)) {
    text = `'${text}`
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

export function buildCsvContent(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(",")
  const bodyLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
  return `\uFEFF${[headerLine, ...bodyLines].join("\r\n")}`
}

export function downloadCsvFile(
  filename: string,
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): void {
  const content = buildCsvContent(headers, rows)
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
