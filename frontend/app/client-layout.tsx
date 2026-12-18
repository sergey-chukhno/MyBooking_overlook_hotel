"use client"

import type React from "react"
import { GeistSans } from "geist/font/sans"
import { GeistMono } from "geist/font/mono"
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

  // Don't show main navigation on admin, employee routes, start page, login page, register page, and style demo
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
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`font-sans ${GeistSans.variable} ${GeistMono.variable}`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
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
