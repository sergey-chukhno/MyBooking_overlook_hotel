import type React from "react"
import type { Metadata } from "next"
import { Bricolage_Grotesque, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google"
import "./globals.css"
import { ClientLayout } from "./client-layout"

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600", "700"],
  display: "swap",
})

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-ui",
  weight: ["400", "500", "600", "700"],
  display: "swap",
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "600", "700"],
  display: "swap",
})

export const metadata: Metadata = {
  title: "MyBooking Overlook — Enterprise Hospitality OS",
  description:
    "Multi-property enterprise hotel operations, compliance audit, and luxury guest booking platform.",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const fontVariables = `${bricolage.variable} ${jakarta.variable} ${jetbrainsMono.variable}`
  return <ClientLayout fontVariables={fontVariables}>{children}</ClientLayout>
}
