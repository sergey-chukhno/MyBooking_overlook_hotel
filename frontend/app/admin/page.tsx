"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CalendarClock, ClipboardList, GraduationCap, Palmtree, Plus } from "lucide-react"
import { AdminLayout } from "@/components/admin/admin-layout"
import { DashboardOverview } from "@/components/admin/dashboard-overview"
import { useAuth } from "@/components/auth-provider"
import { ProtectedRoute } from "@/components/protected-route"
import { useLocale } from "@/lib/i18n"
import { canManageEmployees, canManageReservations, isReadOnlyAuditor } from "@/lib/rbac"

export default function AdminDashboardPage() {
  const router = useRouter()
  const { user } = useAuth()
  const { locale } = useLocale()

  const role = user?.role
  const auditorMode = isReadOnlyAuditor(role)
  const showWorkforceLinks = canManageEmployees(role)

  // Redirect Auditors to their dedicated Compliance & Financial Audit Console
  useEffect(() => {
    if (user && auditorMode) {
      router.replace("/admin/audit")
    }
  }, [auditorMode, router, user])

  return (
    <ProtectedRoute requiredRole="ADMIN">
      {auditorMode ? (
        <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
          Redirecting to Compliance &amp; Financial Audit Console...
        </div>
      ) : (
      <AdminLayout
        title={locale === "fr" ? "Poste de Commande Exécutif" : "Executive Command Deck"}
        subtitle={
          locale === "fr"
            ? "Opérations hôtelières en direct — données PostgreSQL multi-établissements"
            : "Live multi-property hotel operations — zero mock fallbacks"
        }
        headerActions={
          canManageReservations(role) ? (
            <Link
              href="/admin/reservations"
              className="ds-3d-copper-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold tracking-tight"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {locale === "fr" ? "Réservations" : "Reservations"}
              </span>
            </Link>
          ) : undefined
        }
      >
        <div className="space-y-6">
          <DashboardOverview />

          {/* Workforce & HR Quick Access (strictly gated to roles with employee management) */}
          {showWorkforceLinks && (
            <section className="ds-fade-up space-y-3">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                {locale === "fr" ? "Gestion des Équipes & RH" : "Workforce & HR Operations"}
              </h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    href: "/admin/tasks",
                    title: locale === "fr" ? "Tâches" : "Task Management",
                    desc:
                      locale === "fr"
                        ? "Assigner et suivre les tâches opérationnelles"
                        : "Assign and monitor operational tasks",
                    icon: <ClipboardList className="h-4 w-4 text-[#E08E45]" />,
                  },
                  {
                    href: "/admin/shifts",
                    title: locale === "fr" ? "Plannings & Shifts" : "Shift Scheduling",
                    desc:
                      locale === "fr"
                        ? "Planifier les équipes par établissement"
                        : "Schedule property staff shifts",
                    icon: <CalendarClock className="h-4 w-4 text-[#E08E45]" />,
                  },
                  {
                    href: "/admin/training",
                    title: locale === "fr" ? "Formations" : "Staff Training",
                    desc:
                      locale === "fr"
                        ? "Suivre les certifications et formations"
                        : "Assign and track compliance trainings",
                    icon: <GraduationCap className="h-4 w-4 text-[#E08E45]" />,
                  },
                  {
                    href: "/admin/leave",
                    title: locale === "fr" ? "Congés" : "Leave Requests",
                    desc:
                      locale === "fr"
                        ? "Approuver les demandes d'absence"
                        : "Review and approve staff leave",
                    icon: <Palmtree className="h-4 w-4 text-[#E08E45]" />,
                  },
                ].map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="ds-3d-card group flex flex-col gap-2 rounded-[20px] p-4 hover:-translate-y-0.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#E08E45]/30 bg-[#E08E45]/10">
                        {item.icon}
                      </span>
                      <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                    </div>
                    <p className="text-xs text-muted-foreground">{item.desc}</p>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </AdminLayout>
      )}
    </ProtectedRoute>
  )
}
