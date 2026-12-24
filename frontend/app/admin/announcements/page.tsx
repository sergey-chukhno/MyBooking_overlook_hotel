"use client"

import { AdminLayout } from "@/components/admin/admin-layout"
import { AdminAnnouncementsPanel } from "@/components/admin/announcements-panel"
import { ProtectedRoute } from "@/components/protected-route"
import { useLocale } from "@/lib/i18n"

export default function AdminAnnouncementsPage() {
  const { locale } = useLocale()

  return (
    <ProtectedRoute requiredRole="ADMIN">
      <AdminLayout
        title={locale === "fr" ? "Annonces Personnel" : "Staff Announcements"}
        subtitle={
          locale === "fr"
            ? "Publiez des consignes ciblées par département et répondez aux équipes"
            : "Publish department-targeted briefings and reply directly to staff threads"
        }
      >
        <AdminAnnouncementsPanel />
      </AdminLayout>
    </ProtectedRoute>
  )
}
