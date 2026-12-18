"use client"

import type React from "react"
import { Analytics } from "@vercel/analytics/next"
import { ThemeProvider } from "next-themes"
import { Toaster } from "sonner"
import { AuthProvider } from "@/components/auth-provider"
import { Navigation } from "@/components/navigation"
import { LocaleProvider } from "@/lib/i18n"
import { Suspense } from "react"
import { usePathname } from "next/navigation"

function ConditionalNavigation() {
  const pathname = usePathname()

  // Don't show legacy main navigation on admin, employee routes, start page, login, register, and style demo
  if (
    pathname?.startsWith("/employee") ||
    pathname?.startsWith("/admin") ||
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/style-demo"
  ) {
    return null
  }

  return <Navigation />
}

export function ClientLayout({
  children,
  fontVariables = "",
}: Readonly<{
  children: React.ReactNode
  fontVariables?: string
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={fontVariables}>
      <body className="font-sans antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <LocaleProvider>
            <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading...</div>}>
              <AuthProvider>
                <ConditionalNavigation />
                {children}
              </AuthProvider>
            </Suspense>
            <Toaster position="bottom-right" richColors closeButton />
          </LocaleProvider>
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  )
}
