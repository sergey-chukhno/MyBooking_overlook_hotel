"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { GuestPortalShell } from "@/components/ds"

/**
 * Legacy mock route replaced by a clean redirect to the live /my-loyalty ledger.
 */
export default function LoyaltyHistoryPage() {
  const router = useRouter()

  useEffect(() => {
    router.replace("/my-loyalty")
  }, [router])

  return (
    <GuestPortalShell>
      <div className="ds-3d-card rounded-[24px] p-12 text-center text-sm text-muted-foreground">
        Redirecting to your live Loyalty Ledger...
      </div>
    </GuestPortalShell>
  )
}
