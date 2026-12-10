# MyBooking — Phase 4 Master Plan
## Modular Monolith, PostgreSQL Schema Isolation, Platform Modernization & Enterprise Hospitality Suite

- **Document ID:** `PLAN-P4-001`
- **Status:** **APPROVED (General 6-Wave Plan)**
- **Upstream Baseline:** Milestone IdP Closed (`SIGNOFF-IDP-001`, PR #16 @ `98199e5`, `1,253` backend tests + `112` frontend tests + `16` live 5-net probes + `4` Playwright E2E security suites + `CICD-001`–`CICD-012` green)
- **Flyway Starting Version:** **`V13__*.sql`** (`V1`–`V8` Phases 1–3; `V9`–`V12` Milestone IdP)
- **Next Milestone After Phase 4:** **Phase 4.5 (Pulled Forward)** — Rust + Tauri v2 Staff/Admin Desktop Workstation (reusing 100% of Phase 4's Dual-Mode React Design System & stabilized APIs)

---

## 1. Strategic Objectives

Phase 4 transforms MyBooking from a secured single-schema monolith into an **enterprise-grade, multi-property, modular-monolith hospitality platform** rivaling Oracle OPERA Cloud, Mews, and Apaleo, while keeping our CI/CD zero-trust security posture (`T-01`–`T-13`, `ci-required-gate`, `stage-c-main.yml`) 100% intact:

1. **Modern LTS Runtime Baseline (Wave 0):** Upgrade to **Java 25 LTS** (with Java 21 LTS as zero-risk fallback if any annotation processor blocks), **Spring Boot 4.x / Spring Framework 7.x**, and **React 19 / Next.js 16** — closing the remaining Spring Framework 7.0.9 CVEs so `mybooking-backend:e2e` achieves `0` blocking CVEs across full `os + library` Trivy scanning.
2. **Physical Bounded-Context Isolation (Wave 1):** Split monolithic PostgreSQL `public` into **7 isolated schemas** (`auth`, `work`, `room`, `booking`, `event`, `loyalty`, `feedback`), drop cross-schema SQL FKs, introduce explicit Java module ports, and enforce module boundaries in CI via **ArchUnit**.
3. **Enterprise Multi-Property Security & Governance (Wave 2):** Activate DB-backed multi-property tenancy (`property`, `employee_property_assignment`), wire **10 granular hospitality roles** end-to-end (Keycloak → PostgreSQL → `HotelSecurityEvaluator` → REST APIs → BFF → Role-Adaptive UI), enable **Keycloak MFA (TOTP) & WebAuthn/Passkeys**, and deploy **SIEM-ready Structured JSON Logging** with `X-Request-Id` MDC correlation.
4. **Frontend Quality, Dual-Mode Design System & Mobile-First PWA (Wave 3):** Audit and eliminate frontend logic bugs, fetch waterfalls, and edge-case security flaws; build a formal **Dual-Mode Enterprise Design System** (Luxury Client Theme + High-Density Staff/Admin Theme, 100% reusable for Phase 4.5 Rust + Tauri v2); deliver a **Mobile-First PWA** for guest booking.
5. **Complete 7-Domain Enterprise Hospitality Feature Suite (Wave 4):** Specify each feature individually with the owner before coding, implement backend domain invariants + UUIDv7 APIs, and **pair every backend feature with immediate frontend UI visibility** so it is testable end-to-end as we build.
6. **Merise Documentation, Full Verification & Phase 4 Sign-Off (Wave 5):** Update `modelisation/` (MCD/MLD/MPD), validate `V1`–`V16+` on PostgreSQL `16.6-alpine`, pass ArchUnit + `compose-e2e-security`, and deliver `docs/signoff-reports/phase-4-signoff-report.md`.

---

## 2. Six-Wave Execution Architecture

```text
Wave 0: Platform Modernization (P4-W0-T01 .. P4-W0-T04)
   ├─ Java 25 LTS (fallback 21 LTS) + Spring Boot 4 / Spring 7 + @MockitoBean
   ├─ React 19 + Next.js 16 + BFF Vitest / Playwright compatibility
   └─ Full `os + library` Trivy image enforcement on mybooking-backend:e2e (0 CVEs)
   │
   ▼
Wave 1: PostgreSQL 7-Schema Isolation & Module Ports (V13–V14)
   ├─ V13: Create schemas (auth, work, room, booking, event, loyalty, feedback) & SET SCHEMA
   ├─ V14: Drop cross-schema FKs & add application-layer soft-reference validators
   └─ Explicit Java Ports (UserIdentityLookup, EmployeeDepartmentLookup, etc.) + ArchUnit CI gate
   │
   ▼
Wave 2: Multi-Property Tenancy, Granular Hospitality RBAC, MFA/Passkeys & Structured JSON Logs (V15)
   ├─ V15: property & employee_property_assignment tables + DB-backed TenantContextResolver
   ├─ 10 Granular Hospitality Roles wired end-to-end (Keycloak -> DB -> PEP -> API -> BFF -> UI):
   │     GUEST, CLIENT, HOUSEKEEPING, MAINTENANCE, FRONT_DESK, EVENT_COORDINATOR,
   │     REVENUE_MANAGER, PROPERTY_MANAGER, SUPER_ADMIN, AUDITOR
   ├─ Keycloak 26.4.0 TOTP MFA & WebAuthn/Passkeys (mandatory for staff/admin; optional for guests)
   └─ Structured JSON Logging (Logback JSON + BFF JSON) with X-Request-Id MDC correlation
   │
   ▼
Wave 3: Frontend Audit, Formal Dual-Mode Design System, BFF API Composition & Mobile-First Client PWA
   ├─ Full frontend correctness, performance, accessibility & security audit
   ├─ BFF API Composition endpoints (e.g., /api/bff/dashboard/* parallel server-side aggregation)
   ├─ Dual-Mode Design System (shared tokens + Radix/Tailwind primitives for Next.js & Tauri v2)
   └─ Mobile-First responsive client booking flow + PWA manifest/service-worker hygiene
   │
   ▼
Wave 4: 7-Domain Enterprise Hospitality Features + Enterprise Security & Reference Caching (V16+, Per-Feature Spec -> Backend + Paired UI)
   ├─ 4A. room      : Multi-Property Hierarchy, Connecting Rooms/Virtual Suites, ABS Attributes,
   │                  7-State Operational Room Machine (VD/VC/INS/OC/OD/OOO/OOS), Rich Media
   ├─ 4B. booking   : Rate Plans & Cancellation Policies, Guest Folio & Split-Folio Ledger,
   │                  Idempotency-Key Protection, Digital Pre-Check-In / Express Check-Out, Group Blocks & Waitlist
   ├─ 4C. event     : Full BEO (6 Seating Layouts), Setup/Teardown Turnaround Buffers,
   │                  Catering & AV Equipment Packages + BEO Summary Export
   ├─ 4D. work      : Housekeeping Room Credits & Auto-Dispatch Board, SOP Checklists & Proof,
   │                  P1-P3 SLA Priority Escalation Queues, Preventive Maintenance & Shift Log
   ├─ 4E. feedback  : Multi-Dimensional Ratings (6 categories) + NPS, In-Stay Pulse Auto-Recovery
   │                  (auto-dispatches P1 task when score <= 3), Response SLA & Moderation
   ├─ 4F. loyalty   : Multi-Tier Status Engine (SILVER/GOLD/PLATINUM/DIAMOND), Perks & Multipliers,
   │                  Promotions, Expiry & Points+Cash Redemption Ledger
   ├─ 4G. analytics : USALI Executive Intelligence (ADR, RevPAR, TRevPAR, Occupancy, Pace/Pickup,
   │                  Housekeeping Completion %, NPS Trend)
   └─ 4H. enterprise: Tamper-Evident Append-Only Security Audit Trail (SHA-256 hash-chained per property +
                      /admin/audit Auditor Dashboard), Role-Based PII Field-Level Masking (GDPR),
                      Active Session & Device Revocation UI, and Lightweight Read-Through Reference Cache
                      (@Cacheable/@CacheEvict for low-churn catalogs — strictly isolated from bff-redis)
   │
   ▼
Wave 5: Merise Docs (MCD/MLD/MPD), Full Verification & Phase 4 Sign-Off
   └─ Unlocks Phase 4.5 (Rust + Tauri v2 Staff/Admin Desktop Workstation)
```

---

## 3. Working Agreements & Backlog Governance

1. **Wave-by-Wave Trello Backlog:** Detailed Trello cards live in `specs/phase4/` and are authored **one Wave at a time** (starting with Wave 0: `P4-W0-T01` through `P4-W0-T04`) to keep scope crisp and avoid premature over-specification.
2. **Per-Feature Specification Before Coding (Wave 4):** Every hospitality feature in Wave 4 is discussed and specified individually (business rules, edge cases, concurrency locks, DB schema, UUIDv7 DTOs, role permissions, and paired UI screen) before implementation starts.
3. **Zero Security Regressions:** Every Phase 4 PR must keep `ci-required-gate` green, register any new API prefix in `frontend/lib/bff/proxy-allowlist.ts`, keep zero `localStorage` tokens, preserve UUIDv7 external contracts, and maintain `V1`–`V16+` PostgreSQL `16.6-alpine` `ddl-auto: validate` parity.
4. **Explicitly Deferred Beyond Phase 4:**
   - **Phase 4.5 (Next Milestone):** Rust + Tauri v2 Staff/Admin Desktop Workstation + Step-Up MFA (`acr_values` / `max_age` `< 5 min` fresh MFA for high-risk actions).
   - **Phase 5–15:** Transactional Outbox (Phase 5), Resilience4j Circuit Breakers/Bulkheads (Phase 6), Go Edge Gateway Rate Limiting + API Composition + CQRS Redis Bitset Cache (Phase 7), SPIFFE/SPIRE mTLS + Vault Dynamic Secrets + Step-Up MFA on `identity-service` (Phase 8), Kafka/Payment Sagas + Native Mobile Client App (Phase 9), ClickHouse OLAP Materialized-View Cache & Audit Archival (Phase 10), and Grafana Loki/OpenSearch/Prometheus SIEM Stack + Cosign/SLSA/Kyverno (Phase 15).
   - **`CICD-013`–`CICD-016`:** `ghcr.io` promotion, Cosign/SLSA, Vault OIDC CD, and PITR drills (awaiting `OD-08`/`OD-09`).
