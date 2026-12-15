# Reconciled 15-Phase Engineering Roadmap (Trello Backlog Authority)

This document serves as the authoritative architectural baseline and Trello backlog specification for the 15 engineering phases of the MyBooking Platform.

---

## The 15 Phases

```text
PHASE 01: Repository Consolidation & Test Harness Repair
PHASE 02: Zero-Trust Security & Authentication Hardening
PHASE 03: Domain Refactoring & Reservation Core Fixes
MILESTONE IdP: Keycloak Identity Provider Adoption, Next.js BFF & Public UUIDv7 Architecture [COMPLETED]
PHASE 04: Modular Monolith, PostgreSQL Schema Isolation, Platform Modernization & Enterprise Hospitality Suite
PHASE 04.5 (Pulled Forward): Rust + Tauri v2 Staff/Admin Desktop Workstation (Shared Design System)
PHASE 05: Transactional Outbox & In-Memory Domain Events
PHASE 06: C++20 Dynamic Pricing & Yield Engine Integration (gRPC)
PHASE 07: Go Availability Search & Edge API Gateway (Go + Redis)
PHASE 08: Identity Domain Service Extraction & SPIFFE/SPIRE Workload Identity (Java)
PHASE 09: Distributed Event Streaming & Saga Workflows (Kafka, Payment & Notification Svcs)
PHASE 10: Database-per-Service Migration & Analytics Service in Go (ClickHouse + Kafka)
PHASE 11: AI Agent Platform & Deterministic Policy Guard Layer
PHASE 12: Rust IoT Edge Gateway & Smart Room Telemetry (Rust + TimescaleDB)
PHASE 13: ROS 2 Autonomous Robot & Drone Fleet Management (Rust + ROS 2)
PHASE 14: Rust + Tauri Desktop Workstation Application
PHASE 15: Kubernetes DevSecOps Deployment & Production Hardening
```

---

## Detailed Phase Backlog

### PHASE 01: Repository Consolidation & Test Harness Repair
* **Objective**: Remove obsolete root `/src` directory, configure test profiles to resolve Spring Boot 3.5 `BeanDefinitionOverrideException`, and establish 100% test suite pass rate.
* **Scope**: Clean workspace structure, update test YAML profiles, align Maven wrapper.
* **Deliverables**: Consolidated repository root, passing `./mvnw test` suite, ADR-0001, ADR-0002.
* **Dependencies**: None.

### PHASE 02: Zero-Trust Security & Authentication Hardening
* **Objective**: Eliminate the critical `X-User-Id` IDOR vulnerability, enforce cryptographically verified `UserPrincipal` injection, and strengthen JWT secrets.
* **Scope**: Refactor `EmployeeController` and other endpoints to use `@AuthenticationPrincipal`, configure RS256/HMAC-256 keys, remove manual token substring parsing.
* **Deliverables**: Secure endpoints, zero IDOR vulnerabilities, ADR-0003.
* **Dependencies**: Phase 01.

### PHASE 03: Domain Refactoring & Reservation Core Fixes
* **Objective**: Correct date overlap JPQL calculation, fix self-conflict on reservation updates, decouple static room status mutations from dynamic bookings, prevent event overbooking via capacity aggregation and pessimistic locking, enforce post-stay loyalty accrual and cancellation clawbacks, eliminate in-memory analytics heap scans with USALI metrics, wire announcement REST endpoints with department scoping, harden installation availability push-down queries with event update self-exclusion, and stress-test concurrent domain invariants.
* **Scope**: `ReservationRepository`, `ReservationService`, `EventService`, `EventRepository`, `InstallationService`, `LoyaltyService`, `EmployeeService`, `AnalyticsService`, `AnnouncementService`, `AnnouncementController`, `Department` domain attribute, date and capacity validation invariants.
* **Deliverables**: Interval overlap tests passing, back-to-back booking support, event pessimistic locking, loyalty non-negative balance and clawback, leave exclusivity, database-level analytics aggregations (ADR/RevPAR/Occupancy), secured announcement REST API, push-down installation availability, 100% passing concurrency stress test suite.
* **Dependencies**: Phase 02.

### MILESTONE IdP: Keycloak Identity Provider Adoption, Next.js BFF & Public UUIDv7 Architecture *(COMPLETED — Gate 5 Sign-Off: `docs/signoff-reports/milestone-idp-signoff-report.md`)*
* **Objective**: Adopt Keycloak as centralized OAuth2/OIDC authority, eliminate browser token storage via Next.js BFF, migrate user credentials cleanly without runtime email auto-linking, enable asymmetric `RS256`-only JWKS token verification with `UserPrincipal` + `HotelSecurityEvaluator` PEP, and implement the Dual-Key Public UUIDv7 pattern (`ADR-0021`) across all 19 Tier A entities (`V9`–`V12`) with CI/CD Stages A–C (`CICD-001`–`CICD-012`).
* **Scope**: 5-network Docker Compose stack (`kc_db_net`, `bff_idp_net`, `bff_redis_net`, `backend_db_net`, `bff_backend_net`), Keycloak `26.4.0` realm-as-code (`mybooking`), Flyway `V9`–`V12` (`23` JPA entities validated on PostgreSQL `16.6-alpine`), Next.js OIDC BFF with RAM-only Redis + two-operation AES-256-GCM envelope encryption + 21-prefix anti-SSRF proxy + 10s Lua refresh mutex, unified `AuthProvider` cutover, full-stack Playwright `T-01`–`T-13` E2E security suite + artifact hygiene proof, operational security runbooks (`docs/runbooks/idp-operations.md`), and live DR/KEK/session-kill drills.
* **Deliverables**: Self-hosted Keycloak `26.4.0`, asymmetric `RS256`-only verification, zero `localStorage` tokens, non-enumerable public UUIDv7 endpoints across all 18 controllers, `ci-required-gate` + `stage-c-main.yml`, `ADR-0004`, `ADR-0016`, `ADR-0021`, `SIGNOFF-IDP-001`.
* **Dependencies**: Phase 03.

### PHASE 04: Modular Monolith, PostgreSQL Schema Isolation, Platform Modernization & Enterprise Hospitality Suite
* **Objective**: Modernize the platform baseline (Java 25 LTS [fallback 21 LTS], Spring Boot 4 / Spring Framework 7, React 19 / Next.js 16), isolate the monolithic PostgreSQL database into **7 logical schemas** (`auth`, `work`, `room`, `booking`, `event`, `loyalty`, `feedback`) via Flyway migrations starting at **`V13__*`**, activate multi-property tenancy (`property`, `employee_property_assignment`), wire granular hospitality RBAC + Keycloak MFA/Passkeys + structured JSON logging end-to-end, execute a full Next.js frontend correctness/security audit with a formal Dual-Mode Enterprise Design System + Mobile-First PWA, and deliver the complete 7-domain enterprise hospitality feature suite (`room`, `booking`, `event`, `work`, `feedback`, `loyalty`, `analytics`) with paired frontend UI visibility.
* **Scope**: 6 Waves (`docs/roadmap/phase-4-master-plan.md`): Wave 0 Platform Modernization (`P4-W0-*`), Wave 1 PostgreSQL 7-Schema Isolation & ArchUnit Ports (`V13`–`V14`), Wave 2 Multi-Property Tenancy + Granular Hospitality RBAC + Keycloak MFA/Passkeys + Structured JSON Logging (`V15`), Wave 3 Frontend Audit + BFF API Composition + Dual-Mode Design System + Mobile-First PWA, Wave 4 7-Domain Enterprise Hospitality Features + Tamper-Evident SHA-256 Hash-Chained Security Audit Trail (`/admin/audit` Auditor Dashboard) + Role-Based PII Field-Level Masking + Idempotency Keys + Active Session Revocation UI + Lightweight Read-Through Reference Cache (`V16+`, isolated from `bff-redis`), Wave 5 Merise Docs (`modelisation/` MCD/MLD/MPD), full PG 16.6 + 5-Net E2E Gate & Phase 4 Sign-Off.
* **Deliverables**: Java 25/21 + Spring Boot 4 + React 19 baseline (`0`-CVE full Trivy backend image), 7 isolated PostgreSQL schemas with ArchUnit boundary enforcement, multi-property & granular RBAC + MFA/Passkeys end-to-end, formal Dual-Mode Design System + Mobile-First Client PWA, full 7-domain enterprise hospitality suite, ADR-0005, ADR-0017.
* **Dependencies**: Milestone IdP (`SIGNOFF-IDP-001` — Gate 5 Approved).

### PHASE 04.5 (Pulled Forward): Rust + Tauri v2 Staff/Admin Desktop Workstation
* **Objective**: Decouple Staff & Admin operations from the client web portal into a native Rust + Tauri v2 Desktop Workstation immediately after Phase 4 locks the hospitality APIs and shared Dual-Mode Design System (reusing 100% of Phase 4 React Design System components via Tauri v2 WebView and Keycloak native PKCE).
* **Scope**: Tauri v2 desktop shell (macOS/Windows/Linux), role-adaptive staff workspaces (Front Desk, Housekeeping, Maintenance, Events/BEO, Revenue/Management, Auditor), native OIDC PKCE login + **Step-Up MFA LoA 2 (`acr_values=loa-2` / `max_age=300`)** gating for high-risk operations (financial reports, security audit logs, employee creation/role changes/inter-hotel transfers, unmasked guest PII, refunds/property config, and high-value client loyalty redemptions), desktop packaging. *(Hardware keycard encoder & encrypted offline SQLite cache remain in Phase 14.)*
* **Deliverables**: Standalone Staff/Admin desktop workstation application, ADR-0004 desktop addendum.
* **Dependencies**: Phase 04.

### PHASE 05: Transactional Outbox & In-Memory Domain Events
* **Objective**: Decouple state mutations from side-effects using the Transactional Outbox pattern and Spring Application Events, enabling automated post-checkout guest review invitations and operational workflow triggers.
* **Scope**: `outbox` table, Outbox Relay worker, `notification-service` initial module.
* **Deliverables**: Outbox event infrastructure, domain event catalog, automated post-stay triggers, ADR-0006.
* **Dependencies**: Phase 04.

### PHASE 06: C++20 Dynamic Pricing & Yield Engine Integration
* **Objective**: Implement the high-performance C++20 matrix solver and linear programming yield engine, integrating with Spring Boot via gRPC.
* **Scope**: C++20 project, Protobuf contracts, Spring gRPC client, Resilience4j circuit breaker.
* **Deliverables**: Microservice #9 (`pricing-engine`), p99 < 15ms benchmark, ADR-0007.
* **Dependencies**: Phase 05.

### PHASE 07: Go Availability Search & Edge API Gateway
* **Objective**: Implement high-concurrency room search in Go backed by Redis bitset indexes and deploy the Go Edge API Gateway.
* **Scope**: Microservice #1 (`edge-api-gateway` with per-IP/user token-bucket rate limiting, bot/abuse protection & edge API composition), Microservice #10 (`availability-search` CQRS read side), Redis bitset cache syncer (fed by Phase 5 Outbox).
* **Deliverables**: Gateway rate-limiter, 5,000 req/sec search throughput, ADR-0008.
* **Dependencies**: Phase 06.

### PHASE 08: Identity Domain Service Extraction & SPIFFE/SPIRE Workload Identity
* **Objective**: Extract `identity-service` as an autonomous domain service managing user profiles, hotel assignments, and authorization attributes, deploying SPIFFE/SPIRE service identities for inter-service mTLS.
* **Scope**: Microservice #2 (`identity-service`), profile management, tenant authorization attribute resolver, **Step-Up MFA LoA 2 enforcement (`acr` + `auth_time <= 300s` per the `idp-operations.md` §6.4 matrix)** & centralized session/device revocation, HashiCorp Vault dynamic DB credentials, SPIFFE/SPIRE mTLS configuration.
* **Deliverables**: Autonomous identity domain service, SPIFFE workload attestation, inter-service mTLS contracts.
* **Dependencies**: Phase 07.

### PHASE 09: Distributed Event Streaming & Saga Workflows
* **Objective**: Deploy Apache Kafka cluster and orchestrate distributed transactions using Saga choreography across reservations, payments, and loyalty. *(Unlocks dedicated Native Mobile Client App using `mybooking-mobile` Keycloak PKCE once booking, folio, and payment APIs stabilize.)*
* **Scope**: Microservice #7 (`payment-service`), Microservice #8 (`notification-service`), Kafka topic topology, DLQ retry handler.
* **Deliverables**: Zero double-booking Saga workflow, compensating transactions, ADR-0009, ADR-0015.
* **Dependencies**: Phase 08.

### PHASE 10: Database-per-Service Migration & Analytics Service in Go
* **Objective**: Isolate database instances completely per service and deploy `analytics-service` in Go streaming Kafka events into ClickHouse using micro-batching and scheduled rollup jobs (02:00 AM Night Audit, hourly Pacing & Pickup, Comp-Set MPI/ARI/RGI indexing).
* **Scope**: Microservice #11 (`analytics-service`), Go micro-batch consumer, ClickHouse OLAP schema & materialized views, cron rollup workers, database network segmentation, and **Encrypted & Digitally Signed Report/Document Vault** (SSE-KMS per-property encrypted object storage for financial reports, guest manifests, BEOs, and internal hotel documentation; authorized download gateway enforcing RBAC + tenancy + Step-Up MFA `LoA 2` + audit logging; dynamic per-user/timestamp PDF watermarking; and **mandatory cryptographic PDF digital signatures** + `X-Document-SHA256` tamper verification).
* **Deliverables**: Sub-second RevPAR/ADR aggregations across 10M rows, automated Night Audit snapshots, SSE-KMS encrypted + dynamically watermarked + digitally signed report/document export pipeline, ADR-0014.
* **Dependencies**: Phase 09.

### PHASE 11: AI Agent Platform & Deterministic Policy Guard Layer
* **Objective**: Build sandboxed AI Agent Gateway with prompt-injection defense, RBAC authorization tool layers, and AI Feedback Sentiment Analysis with operational auto-triage (dispatching P1 EmployeeTasks for negative stays).
* **Scope**: AI Model Gateway, RAG vector store (pgvector/Redis) respecting property-scoped RBAC and SSE-KMS encrypted internal hotel documentation boundaries, deterministic policy checker, human-in-the-loop approval, NLP feedback triage pipeline.
* **Deliverables**: AI guest concierge, AI operational copilot, automated feedback sentiment triage, ADR-0010.
* **Dependencies**: Phase 10.

### PHASE 12: Rust IoT Edge Gateway & Smart Room Telemetry
* **Objective**: Deploy Rust IoT Edge Gateway handling MQTT telemetry and smart door lock BLE command dispatch into TimescaleDB.
* **Scope**: Microservice #12 (`iot-gateway-service`), TimescaleDB time-series schema, device registration.
* **Deliverables**: 20,000 events/sec telemetry ingestion, ADR-0011.
* **Dependencies**: Phase 11.

### PHASE 13: ROS 2 Autonomous Robot & Drone Fleet Management
* **Objective**: Implement autonomous robot cleaning and inspection mission dispatch in Rust interfacing with ROS 2 Nav2.
* **Scope**: Microservice #13 (`robot-fleet-service`), ROS 2 bridge, human proximity safety overrides.
* **Deliverables**: Automated housekeeping mission dispatcher, safety kill-switch, ADR-0012.
* **Dependencies**: Phase 12.

### PHASE 14: Rust + Tauri Desktop Workstation — Hardware Integration & Offline Hardening
* **Objective**: Extend the Phase 4.5 Rust + Tauri v2 Desktop Workstation with encrypted SQLite offline cache and native keycard hardware encoder plugin support for resilient property operations.
* **Scope**: Encrypted SQLite offline queue/sync, hardware keycard encoder plugin, production auto-updater & code-signed workstation installers.
* **Deliverables**: Hardware-enabled offline-resilient workstation installer, ADR-0004.
* **Dependencies**: Phase 04.5 & Phase 13.

### PHASE 15: Kubernetes DevSecOps Deployment & Production Hardening
* **Objective**: Deploy full 13-microservice topology to Kubernetes using Helm charts, SPIFFE/SPIRE mTLS, and end-to-end DevSecOps pipelines.
* **Scope**: Helm charts, Kyverno admission policies, Cosign image signing & SLSA provenance (`CICD-014`), OpenTelemetry + Grafana Loki/OpenSearch/Prometheus SIEM dashboards (ingesting Wave 2 structured JSON logs), k6 distributed load testing.
* **Deliverables**: Production Kubernetes cluster deployment, automated CI/CD pipeline, ADR-0013.
* **Dependencies**: Phase 14.
