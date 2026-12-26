"use client"

import type React from "react"
import { ThemeProvider } from "next-themes"
import { Toaster } from "sonner"
import { AuthProvider } from "@/components/auth-provider"
import { Navigation } from "@/components/navigation"
import { PwaRegister } from "@/components/pwa-register"
import { LocaleProvider } from "@/lib/i18n"
import { Suspense } from "react"
import { usePathname } from "next/navigation"

function ConditionalNavigation() {
  const pathname = usePathname()

  // Don't show legacy main navigation on routes using WorkspaceShell or GuestPortalShell
  if (
    pathname?.startsWith("/employee") ||
    pathname?.startsWith("/admin") ||
    pathname === "/" ||
    pathname === "/rooms" ||
    pathname?.startsWith("/rooms/") ||
    pathname === "/events" ||
    pathname === "/my-reservations" ||
    pathname === "/my-events" ||
    pathname === "/my-loyalty" ||
    pathname === "/loyalty-history" ||
    pathname === "/my-feedback" ||
    pathname === "/profile" ||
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
            <PwaRegister />
            <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading...</div>}>
              <AuthProvider>
                <ConditionalNavigation />
                {children}
              </AuthProvider>
            </Suspense>
            <Toaster position="bottom-right" richColors closeButton />
          </LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
