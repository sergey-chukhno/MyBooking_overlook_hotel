"use client"

import { useEffect } from "react"

/**
 * Registers the security-hardened static-only Service Worker (/sw.js).
 * Uses zero browser Web Storage APIs (T-05 compliant).
 */
export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return
    }
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .catch(() => {
        // Non-blocking in unsupported/insecure contexts
      })
  }, [])

  return null
}
