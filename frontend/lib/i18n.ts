"use client"

import { createContext, createElement, useContext, useMemo, useState, type ReactNode } from "react"

export type Locale = "en" | "fr"

const DICTIONARIES: Record<Locale, Record<string, string>> = {
  en: {
    "brand.name": "MyBooking Overlook",
    "nav.dashboard": "Dashboard",
    "nav.users": "Users",
    "nav.rooms": "Rooms",
    "nav.reservations": "Reservations",
    "nav.events": "Events",
    "nav.employees": "Employees",
    "nav.feedback": "Feedback",
    "nav.loyalty": "Loyalty",
    "nav.analytics": "Analytics",
    "nav.settings": "Settings",
    "nav.audit": "Compliance Audit",
    "nav.housekeeping": "Housekeeping",
    "nav.frontDesk": "Front Desk",
    "nav.announcements": "Announcements",
    "nav.leave": "Leave Requests",
    "nav.profile": "Profile",
    "nav.logout": "Log out",
    "guest.explore": "Explore",
    "guest.suites": "Suites",
    "guest.experiences": "Experiences",
    "guest.events": "Events",
    "guest.myStays": "My Stays",
    "guest.loyalty": "Loyalty",
    "guest.profile": "Profile",
    "guest.account": "Account",
    "guest.signIn": "Sign In",
    "guest.register": "Register",
    "guest.bookSuite": "Book Suite",
    "guest.viewSuite": "View Suite",
    "guest.searchSuites": "Search Suites",
    "guest.available": "Available",
    "guest.occupied": "Occupied",
    "guest.perNight": "/ night",
    "guest.guests": "Guests",
    "guest.guest": "Guest",
    "guest.bookEvent": "Book Event",
    "guest.staffPortal": "Staff Portal",
    "guest.adminConsole": "Admin Console",
    "shell.searchPlaceholder": "Jump to workspace or action...",
    "shell.quickCommand": "Quick Command",
    "shell.noResults": "No matching destinations.",
    "shell.collapseSidebar": "Collapse sidebar",
    "shell.expandSidebar": "Expand sidebar",
    "shell.toggleTheme": "Toggle light / dark theme",
    "shell.auditorBanner":
      "Read-Only Compliance Mode: Cross-property inspection active. All create, update, and delete actions are blocked at the API boundary.",
    "table.search": "Filter records...",
    "table.empty": "No records found.",
    "table.error": "Unable to load data from backend.",
    "table.retry": "Retry",
    "table.previous": "Previous",
    "table.next": "Next",
    "table.showing": "Showing",
    "table.of": "of",
  },
  fr: {
    "brand.name": "MyBooking Overlook",
    "nav.dashboard": "Tableau de bord",
    "nav.users": "Utilisateurs",
    "nav.rooms": "Chambres",
    "nav.reservations": "Réservations",
    "nav.events": "Événements",
    "nav.employees": "Employés",
    "nav.feedback": "Avis clients",
    "nav.loyalty": "Fidélité",
    "nav.analytics": "Analytique",
    "nav.settings": "Paramètres",
    "nav.audit": "Audit & Conformité",
    "nav.housekeeping": "Gouvernance / Étages",
    "nav.frontDesk": "Réception",
    "nav.announcements": "Annonces",
    "nav.leave": "Congés",
    "nav.profile": "Profil",
    "nav.logout": "Déconnexion",
    "guest.explore": "Explorer",
    "guest.suites": "Suites",
    "guest.experiences": "Expériences",
    "guest.events": "Événements",
    "guest.myStays": "Mes séjours",
    "guest.loyalty": "Fidélité",
    "guest.profile": "Profil",
    "guest.account": "Compte",
    "guest.signIn": "Connexion",
    "guest.register": "S'inscrire",
    "guest.bookSuite": "Réserver",
    "guest.viewSuite": "Voir la suite",
    "guest.searchSuites": "Rechercher",
    "guest.available": "Disponible",
    "guest.occupied": "Occupée",
    "guest.perNight": "/ nuit",
    "guest.guests": "Voyageurs",
    "guest.guest": "Voyageur",
    "guest.bookEvent": "Réserver",
    "guest.staffPortal": "Portail Équipe",
    "guest.adminConsole": "Console Admin",
    "shell.searchPlaceholder": "Aller vers un espace ou une action...",
    "shell.quickCommand": "Commande rapide",
    "shell.noResults": "Aucun résultat correspondant.",
    "shell.collapseSidebar": "Réduire la barre latérale",
    "shell.expandSidebar": "Développer la barre latérale",
    "shell.toggleTheme": "Changer le thème clair / sombre",
    "shell.auditorBanner":
      "Mode Audit Lecture Seule : Inspection multi-établissements active. Toutes les modifications sont bloquées côté serveur.",
    "table.search": "Filtrer les éléments...",
    "table.empty": "Aucun enregistrement trouvé.",
    "table.error": "Impossible de charger les données du serveur.",
    "table.retry": "Réessayer",
    "table.previous": "Précédent",
    "table.next": "Suivant",
    "table.showing": "Affichage",
    "table.of": "sur",
  },
}

export function translate(locale: Locale, key: string, fallback?: string): string {
  return DICTIONARIES[locale]?.[key] ?? DICTIONARIES.en[key] ?? fallback ?? key
}

interface LocaleContextValue {
  locale: Locale
  setLocale: (next: Locale) => void
  toggleLocale: () => void
  t: (key: string, fallback?: string) => string
}

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined)

/**
 * In-memory EN/FR locale provider (strictly React state, zero browser storage per T-05).
 */
export function LocaleProvider({
  children,
  initialLocale = "en",
}: {
  children: ReactNode
  initialLocale?: Locale
}) {
  const [locale, setLocale] = useState<Locale>(initialLocale)

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale: () => setLocale((prev) => (prev === "en" ? "fr" : "en")),
      t: (key: string, fallback?: string) => translate(locale, key, fallback),
    }),
    [locale],
  )

  return createElement(LocaleContext.Provider, { value }, children)
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext)
  if (!ctx) {
    return {
      locale: "en",
      setLocale: () => {},
      toggleLocale: () => {},
      t: (key: string, fallback?: string) => translate("en", key, fallback),
    }
  }
  return ctx
}
