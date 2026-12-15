# MyBooking — Milestone IdP Operational Security Runbook

- **Document ID:** `RUNBOOK-IDP-001`
- **Card Reference:** `IDP-T14` (Gate 5 — Operational Readiness), `P4-W2-T04` (MFA & Passkeys)
- **Applies To:** Keycloak `26.5.6`, Next.js `16.5.1` OIDC BFF (`mybooking-bff`), Redis `7.4.1` (`bff-redis`), Spring Boot `4.1.3` / Java `25` Resource Server (`mybooking-backend`), PostgreSQL `16.6-alpine` (`keycloak-db` & `app-db`)
- **Security Baselines:** `SEC-STD-001`, `ADR-0003`, `ADR-0004`, `ADR-0016`, `ADR-0017`, `ADR-0021`, `docs/security/milestone-idp-threat-model.md` (`T-01`–`T-13`)

---

## 1. Topology, 5-Network Segmentation & Environment Startup

### 1.1 Logical 5-Network Isolation Matrix (`SEC-IAM-006`)
All production and containerized E2E deployments strictly enforce 5 logical network trust boundaries (verified statically by `scripts/ci/lint-infra-policy.sh` and live by `scripts/ci/verify-network-isolation.sh`):

| # | Network | `internal` | Allowed Members | Explicitly Excluded | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `kc_db_net` | `true` | `keycloak`, `keycloak-db` | `nextjs-bff`, `spring-backend`, `bff-redis`, `app-db` | Isolates Keycloak credential hashes & PII database; zero host ports exposed. |
| 2 | `bff_idp_net` | `false` (egress/ingress) | `nextjs-bff`, `keycloak` | `spring-backend`, `app-db`, `keycloak-db`, `bff-redis` | Confidential OIDC `/token` exchange & back-channel logout between BFF and IdP. |
| 3 | `bff_redis_net` | `true` in prod | `nextjs-bff`, `bff-redis` | `spring-backend`, `keycloak`, `app-db`, `keycloak-db` | Encrypted BFF session blobs, OIDC PKCE transactions, and 10s refresh mutex locks. |
| 4 | `backend_db_net` | `true` in prod | `spring-backend`, `app-db` | `nextjs-bff`, `keycloak`, `keycloak-db`, `bff-redis` | Domain transactional database (`V1`–`V12`, 23 JPA entities). |
| 5 | `bff_backend_net` | `true` | `nextjs-bff`, `spring-backend` | `keycloak`, `keycloak-db`, `bff-redis`, `app-db` | Internal API proxy traffic carrying server-injected `Authorization: Bearer <RS256>`. |

> **JWKS Retrieval Boundary:** `spring-backend` is **never** attached to `bff_idp_net` or `kc_db_net`. In production it fetches public `RS256` JWKS over HTTPS from the canonical public IdP ingress (`APP_SECURITY_JWK_SET_URI`); in containerized E2E it uses the read-only `kc-jwks-edge` proxy exposing only `GET /realms/mybooking/protocol/openid-connect/certs`.

### 1.2 Local Development & Containerized E2E Startup
All local development host bindings are restricted strictly to `127.0.0.1` (never `0.0.0.0`):
- `127.0.0.1:3000` → Next.js BFF (`nextjs-bff`)
- `127.0.0.1:8180` → Keycloak `26.4.0` (`keycloak`; management `:9000` is internal-only)
- `127.0.0.1:6379` (or `REDIS_HOST_PORT`) → BFF Redis `7.4.1` (`bff-redis`, RAM-only)
- `127.0.0.1:5433` (or `DB_HOST_PORT`) → Application PostgreSQL `16.6` (`app-db`)
- `keycloak-db` → **zero host ports** (reachable strictly via `kc_db_net`)

```bash
# Start base infrastructure for local host development
cp .env.example .env
docker compose up -d --wait

# Start full 5-network containerized E2E stack (with synthetic test credentials)
docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d --build --wait

# Verify live 5-network isolation & Redis RAM-only/ACL enforcement
./scripts/ci/verify-network-isolation.sh

# Tear down cleanly
docker compose -f docker-compose.yml -f docker-compose.e2e.yml down -v
```

### 1.3 Production TLS & Fail-Closed Environment Checklist
Before any non-dev deployment, verify:
1. `NODE_ENV=production` and `BFF_ALLOW_LOCAL_HTTP_E2E` is **unset**.
2. `APP_BASE_URL` and `OIDC_ISSUER` use **`https://`** (fail-closed in `frontend/lib/bff/config.ts`; activates `__Host-bm_session` and `__Host-oidc_txn` with `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`).
3. `REDIS_URL` uses **`rediss://`** (TLS) whenever Redis traffic traverses any non-private or shared network link (enforced by `validateRedisUrl` in `config.ts`).
4. `KC_SSL_REQUIRED=ALL` and `KC_IMPORT_DEV_USERS=false` on Keycloak.
5. `BFF_MASTER_KEK_JSON`, `OIDC_TXN_SECRET`, and `KC_CLIENT_SECRET_BFF` are injected from KMS/Vault (never `dev_only_*`, never all-zero KEK).
6. `APP_SECURITY_ISSUER_URI` and `APP_SECURITY_JWK_SET_URI` are explicit HTTPS URLs (`FailFastSecretStartupTest` guarantees Spring Boot fails startup if unset).

---

## 2. Zero-Downtime BFF KEK Rotation & Safe Retirement (`T-02`)

The BFF encrypts every Redis session using **two-operation AES-256-GCM envelope encryption** (`frontend/lib/bff/crypto.ts`):
- Each session gets a fresh random 256-bit DEK (`wrappedDek` under active KEK with AAD `v1:wrap:{sid}:{keyVersion}:{refreshVersion}`, and `ciphertext` under DEK with AAD `v1:payload:{sid}:{keyVersion}:{refreshVersion}`).
- `BFF_MASTER_KEK_JSON` holds a keyring: `{"activeKeyId":"v2","keys":{"v1":"<old-32B-b64>","v2":"<new-32B-b64>"}}`.

### 2.1 Step-by-Step Zero-Downtime Rotation
1. **Generate a new 256-bit (32-byte) canonical base64 KEK (`v2`) in KMS/Vault:**
   ```bash
   openssl rand -base64 32
   ```
2. **Stage & Promote `v2` While Retaining `v1` Read-Only:**
   - Update `BFF_MASTER_KEK_JSON` in Secret Manager so `activeKeyId` is `"v2"` and `keys` contains **both** `"v1"` and `"v2"`.
   - Perform a rolling restart of `nextjs-bff` replicas.
   - New logins and token refreshes immediately encrypt under `v2`; existing sessions encrypted under `v1` continue decrypting seamlessly until their next refresh or expiry.
3. **Mandatory Minimum Retention Window (`>= 9` Hours):**
   - Retain `"v1"` in `BFF_MASTER_KEK_JSON.keys` for **at least `9` hours (`32,400s` = `8h` `BFF_SESSION_ABSOLUTE_TTL_SECONDS` + `1h` safety grace)**.
   - Never retire an old KEK early during routine rotation (doing so forces immediate `401` re-authentication for any active `v1` session).
4. **Dual Pre-Retirement Verification Gate (BOTH must return `0`):**
   - **Check A — Telemetry Metric:** Confirm Prometheus counter `increase(bff_session_decrypt_total{key_version="v1"}[1h]) == 0` over the trailing hour.
   - **Check B — Non-Blocking Redis `SCAN` (NEVER use `KEYS *` in production):**
     ```bash
     # Uses non-blocking SCAN cursor iteration to count any remaining envelopes tagged keyVersion="v1"
     docker exec mybooking-bff-redis sh -c '
       cursor=0
       v1_count=0
       while :; do
         out=$(redis-cli --user "${REDIS_ACL_USER:-bff_app}" --pass "${REDIS_PASSWORD}" --no-auth-warning --raw SCAN "$cursor" MATCH "bff:session:*" COUNT 200)
         cursor=$(echo "$out" | head -n 1)
         keys=$(echo "$out" | tail -n +2)
         for k in $keys; do
           [ -z "$k" ] && continue
           blob=$(redis-cli --user "${REDIS_ACL_USER:-bff_app}" --pass "${REDIS_PASSWORD}" --no-auth-warning --raw GET "$k")
           if echo "$blob" | grep -q "\"keyVersion\":\"v1\""; then
             v1_count=$((v1_count + 1))
           fi
         done
         [ "$cursor" = "0" ] && break
       done
       echo "Remaining v1 session envelopes: ${v1_count}"
       test "$v1_count" -eq 0
     '
     ```
5. **Retire `v1`:** Only after Check A (`== 0`) **and** Check B (`== 0`) pass, remove `"v1"` from `BFF_MASTER_KEK_JSON.keys`, roll `nextjs-bff`, and schedule cryptographic destruction of `v1` in KMS/Vault.

### 2.2 Emergency KEK Compromise Procedure
If a KEK is suspected compromised:
1. Immediately rotate `BFF_MASTER_KEK_JSON` to a fresh `"v_emergency"` key **without** retaining the compromised key (intentionally invalidating all sessions encrypted under the compromised key).
2. Roll `nextjs-bff` immediately — any existing `__Host-bm_session` encrypted under the revoked key fails closed with `401` and forces fresh OIDC PKCE login.
3. Also rotate `OIDC_TXN_SECRET` and `KC_CLIENT_SECRET_BFF` in parallel.

---

## 3. Keycloak `RS256` Signing Key Rotation & Compromise Response (`T-10`)

Spring Boot (`NimbusJwtDecoder`) strictly enforces **`SignatureAlgorithm.RS256`-only**, caches JWKS in memory, refreshes on unknown `kid` within bounded HTTP timeouts (`1,500ms` connect / `2,000ms` read), and **fails closed (`401`)** when a `kid` is absent or JWKS refresh fails.

### 3.1 Controlled Zero-Downtime `RS256` Key Rotation
1. **Stage Passive Key (`kid-new`):** In Keycloak Admin Console → **Realm Settings → Keys → Providers → Add `rsa-generated`** (`Algorithm: RS256`, `Key size: 2048` or `4096`, `Active: ON`, `Enabled: ON`, **lower priority** than current active key so it publishes in JWKS before signing tokens).
2. **Wait `>= 5` Minutes:** Allow caches/edge proxies to observe `kid-new` in `/realms/mybooking/protocol/openid-connect/certs`.
3. **Promote `kid-new` to Active:** Raise `kid-new` priority above `kid-old` (Keycloak now signs all new tokens with `kid-new` while `kid-old` remains passive in JWKS).
4. **Wait `>= 15` Minutes:** Exceeds `accessTokenLifespan` (`300s` = `5m`) + `30s` clock skew + JWKS refresh margin so all `kid-old` access tokens have naturally expired.
5. **Retire `kid-old`:** Set `kid-old` `Active: OFF` → `Enabled: OFF`, then delete the provider. Verify `curl -fsS ${APP_SECURITY_JWK_SET_URI}` lists only `kid-new`.

### 3.2 Emergency Signing Key or Client Secret Compromise
1. **Revoke Compromised Signing Key:** Immediately disable and delete the compromised `RS256` key provider in Keycloak, promote a fresh `RS256` key, and set **Realm Settings → Tokens → Revoke Refresh Token / Not Before = Push Now** (forces immediate invalidation of all outstanding tokens).
2. **Trigger Back-Channel Mass Logout:** In Keycloak Admin Console → **Sessions → Logout all** (triggers signed OIDC `logout_token` delivery to `POST /api/auth/backchannel-logout`, purging Redis sessions via `bff:idx:kcsid:{sid}` and `bff:idx:sub:{sub}`).
3. **Rotate `mybooking-bff` Client Secret:** Regenerate secret in Keycloak → **Clients → `mybooking-bff` → Credentials**, update `KC_CLIENT_SECRET_BFF` in Vault/KMS, and roll `nextjs-bff`.

---

## 4. Keycloak Disaster Recovery & Database Snapshot Protocol

Keycloak owns user credentials, MFA, and the immutable external subject (`sub`) UUIDs that bind to `app_user(external_issuer, external_subject)`. Losing `keycloak-db` without backup would break every existing `(iss, sub)` mapping.

### 4.1 Encrypted Backup Procedure (`keycloak-db` & Pre-Migration `app-db`)
> **Security Rule:** `keycloak-db` dumps contain PBKDF2-SHA512 password hashes and PII. Always store dumps **encrypted at rest** (e.g., KMS/age/GPG envelope encryption) in restricted off-box storage; never commit dumps to Git or leave plaintext dumps on developer workstations.

```bash
# 1. Create custom-format logical backup of keycloak-db (zero plaintext secrets in logs)
docker exec mybooking-keycloak-db \
  pg_dump -U "${KC_DB_USER:-keycloak}" -d "${KC_DB_NAME:-keycloak}" -Fc \
  > /tmp/keycloak_db_backup.dump

# 2. Pre-migration app-db snapshot (mandatory before any Flyway V13+ Phase 4 rollout)
docker exec mybooking-app-db \
  pg_dump -U "${DB_USER:-mybooking}" -d "${DB_NAME:-mybooking}" -Fc \
  > /tmp/app_db_pre_migration.dump

# 3. Encrypt before off-box upload (example using OpenSSL AES-256-GCM / KMS in prod)
# gpg --symmetric --cipher-algo AES256 /tmp/keycloak_db_backup.dump
# shred -u /tmp/keycloak_db_backup.dump
```

### 4.2 Full `keycloak-db` Wipe & Restore Procedure
```bash
# 1. Stop Keycloak to quiesce database connections
docker compose stop keycloak

# 2. Drop and recreate the keycloak database cleanly
docker exec mybooking-keycloak-db psql -U "${KC_DB_USER:-keycloak}" -d postgres \
  -c "DROP DATABASE IF EXISTS ${KC_DB_NAME:-keycloak} WITH (FORCE);"
docker exec mybooking-keycloak-db psql -U "${KC_DB_USER:-keycloak}" -d postgres \
  -c "CREATE DATABASE ${KC_DB_NAME:-keycloak} OWNER ${KC_DB_USER:-keycloak};"

# 3. Restore from verified custom-format dump
docker exec -i mybooking-keycloak-db \
  pg_restore -U "${KC_DB_USER:-keycloak}" -d "${KC_DB_NAME:-keycloak}" --no-owner --role="${KC_DB_USER:-keycloak}" \
  < /tmp/keycloak_db_backup.dump

# 4. Restart Keycloak and wait for healthcheck UP
docker compose start keycloak
```

### 4.3 Post-Restore Identity Continuity Verification
After `keycloak` reports healthy, authenticate via the BFF (`/login` → Keycloak PKCE → `/api/bff/auth/me`) and confirm:
1. `GET /api/bff/auth/me` returns `200 OK`.
2. The returned `publicId` matches the pre-disaster `app_user.public_id` **exactly** (zero duplicate JIT rows created; `(external_issuer, external_subject)` continuity preserved 100%).

---

## 5. Incident Response, Auth-Abuse Monitoring & Artifact Hygiene (`T-01`, `T-13`)

### 5.1 Security Alerting Rules
Configure SIEM / log-based alerts on the following high-signal audit markers:

| Alert | Log / Metric Signal | Threshold | Automated / Operator Action |
| :--- | :--- | :--- | :--- |
| **Case 3 Email-Collision ATO Attempt** | `SECURITY_AUDIT [CASE_3_EMAIL_COLLISION]` or `CASE_3_RACE_COLLISION` | `>= 1` event | Investigate `(iss, sub)` & target email; confirm zero auto-linking occurred; block rogue IdP account if malicious. |
| **Privileged JIT Escalation Attempt** | `SECURITY_AUDIT [JIT_PRIVILEGED_ROLE_DENIED]` | `>= 1` event | Audit Keycloak realm role assignments immediately; revoke compromised admin/staff session. |
| **Brute-Force / Credential Stuffing** | Keycloak `LOGIN_ERROR` burst + temporary lockout events | `>= 20` / 5m per IP or account | Verify Keycloak brute-force delay is throttling; enforce WAF/IP rate-limiting at edge ingress. |
| **Refresh-Token Replay / Theft** | BFF `invalid_grant` refresh purge (`SESSION_EXPIRED`) | `>= 3` / 10m for same `sub` | Treat as potential token theft; execute Emergency User Session Kill (§5.2) and force password reset in Keycloak. |
| **Disabled User / Inactive Staff Access** | `403 ACCOUNT_DISABLED` or inactive `EmployeeStatus` rejection | `>= 1` event post-offboarding | Confirm Keycloak user is also disabled and all Redis sessions for `sub` are purged. |

### 5.2 Emergency Single-User Session Kill (Redis + Keycloak)
To immediately revoke all active BFF sessions for a compromised user (`SUB=<keycloak-sub>`):

```bash
# 1. Disable user / logout all sessions in Keycloak Admin Console (or Admin API)
# 2. Purge all Redis BFF sessions indexed under bff:idx:sub:<SUB> (uses SMEMBERS/DEL, NEVER KEYS *)
SUB="00000000-0000-4000-a000-000000000003"
docker exec mybooking-bff-redis sh -c "
  sids=\$(redis-cli --user \"${REDIS_ACL_USER:-bff_app}\" --pass \"${REDIS_PASSWORD}\" --no-auth-warning --raw SMEMBERS \"bff:idx:sub:${SUB}\")
  for sid in \$sids; do
    [ -z \"\$sid\" ] && continue
    redis-cli --user \"${REDIS_ACL_USER:-bff_app}\" --pass \"${REDIS_PASSWORD}\" --no-auth-warning DEL \"bff:session:\${sid}\" \"bff:lock:refresh:\${sid}\" >/dev/null
    echo \"Purged session bff:session:\${sid}\"
  done
  redis-cli --user \"${REDIS_ACL_USER:-bff_app}\" --pass \"${REDIS_PASSWORD}\" --no-auth-warning DEL \"bff:idx:sub:${SUB}\" >/dev/null
"
```
**Expected Outcome:** Any browser holding a previously valid `bm_session` / `__Host-bm_session` cookie immediately receives **`401 Unauthorized`** on the very next `/api/bff/**` request and `{ "authenticated": false }` on `/api/auth/session`.

### 5.3 Telemetry, Log & CI Artifact Secret Scrubbing (`T-13`)
1. **Application Logs & OpenTelemetry:** Never log `Authorization`, `Cookie`, `Set-Cookie`, `access_token`, `refresh_token`, `id_token`, `code_verifier`, `KC_CLIENT_SECRET_BFF`, or `BFF_MASTER_KEK_JSON`. Error responses use sanitized RFC 7807 / RFC 9457 Problem Details (zero stack traces).
2. **Playwright E2E Artifacts (`e2e/playwright.config.ts`):** Raw capture channels (`trace`, `screenshot`, `video`, `recordHar`, `error-context.md`) are disabled (`preserveOutput: "never"`).
3. **Pre-Upload CI Gate (`scripts/ci/inspect-e2e-artifacts.mjs`):** Runs before every CI artifact upload (enforcing `retention-days: 7`) and fails closed if any JWT (`eyJ...`), Bearer header, `bm_session` value, `code_verifier`, secret, or forbidden capture file exists.
4. **Negative Proof (`scripts/ci/run-artifact-hygiene-negative-test.mjs`):** Continuously proves `0 / 2` synthetic markers survive in failing Playwright runs on every `compose-e2e-security` and `stage-c-main` execution.

---

## 6. MFA, WebAuthn/Passkeys, Step-Up Auth (LoA 1 vs. LoA 2) & Device Lifecycle (`P4-W2-T04`)

### 6.1 Realm-as-Code MFA & Passkey Policy (`infra/keycloak/realm-mybooking.json`)
All cryptographic MFA settings are versioned in Git and statically enforced in CI by `scripts/ci/lint-infra-policy.sh`:
- **TOTP Policy:** `totp`, `HmacSHA256`, `6` digits, `30s` period, `lookAheadWindow: 1`, `otpPolicyCodeReusable: false`.
- **WebAuthn / FIDO2 Passkeys (2FA & Passwordless):** Relying Party `"MyBooking Overlook Hotel"`, algorithms `["ES256", "RS256"]`, `userVerificationRequirement: "preferred"`, `avoidSameAuthenticatorRegister: true`, passwordless `requireResidentKey: "Yes"`.
- **Enabled Required Actions:** `CONFIGURE_TOTP`, `webauthn-register`, `webauthn-register-passwordless`, and Keycloak's native single-use **`recovery-authn-codes-action`**.
- **Browser Authentication Flow (`mybooking-browser-mfa`):**
  1. `auth-cookie` (`ALTERNATIVE`)
  2. `mybooking-browser-forms` (`ALTERNATIVE`): `auth-username-password-form` (`REQUIRED`) → `mybooking-mfa-conditional` (`CONDITIONAL` on `conditional-user-configured`, accepting `auth-otp-form`, `webauthn-authenticator`, or `auth-recovery-authn-code-form`).
  - Any user with an enrolled OTP/Passkey is **always challenged** at login; synthetic CI/E2E accounts without pre-enrolled devices remain deterministically testable.

### 6.2 Device Enrollment & Recovery Backup Codes
1. **Staff & Admin Mandatory Enrollment (Production Onboarding):**
   - When provisioning any staff or admin role (`HOUSEKEEPING`, `MAINTENANCE`, `FRONT_DESK`, `EVENT_COORDINATOR`, `REVENUE_MANAGER`, `PROPERTY_MANAGER`, `SUPER_ADMIN`, `AUDITOR`), the administrator assigns **`CONFIGURE_TOTP`** (or **`webauthn-register`**) plus **`recovery-authn-codes-action`** as Required Actions on the user in Keycloak.
   - On first login, Keycloak blocks token issuance until the user completes MFA registration and saves their 12 single-use recovery codes.
   - **Dual-Factor Recommendation:** Privileged roles (`PROPERTY_MANAGER`, `SUPER_ADMIN`, `AUDITOR`) should enroll **two independent factors** (e.g., primary FIDO2 Passkey / YubiKey + backup TOTP app).
2. **Guest Self-Service Opt-In:**
   - Guests (`ROLE_CLIENT`) may enroll TOTP, Passkeys, and Recovery Codes at any time via the Keycloak Account Console (`/realms/mybooking/account/#/account-security/signing-in`).

### 6.3 Lost / Stolen Device Containment & Back-Channel Session Revocation
If a staff member or guest reports a lost or stolen phone/security key:
1. **Out-of-Band Identity Verification:** For staff, verify identity via manager confirmation + employee ID (video call or in-person). Never reset MFA solely via an email request.
2. **Immediate Credential Revocation:** In Keycloak Admin Console → **Users → `<user>` → Credentials**, delete the compromised OTP or WebAuthn credential immediately.
3. **Kill All Active Sessions (Back-Channel Logout):** In Keycloak Admin Console → **Users → `<user>` → Sessions → Logout all** (triggers signed OIDC `logout_token` to `POST /api/auth/backchannel-logout`, purging all Redis BFF sessions indexed under `bff:idx:sub:{sub}`). If urgent, also run the Redis kill command in §5.2.
4. **Force Re-Enrollment:** Attach `CONFIGURE_TOTP` / `webauthn-register` + `recovery-authn-codes-action` Required Actions so the user must enroll a brand-new device on next login.
5. **Audit Record:** Confirm the credential deletion and forced logout appear in Keycloak Admin Events (and the Wave 4 Append-Only Security Audit Log).

### 6.4 Operation-Specific Step-Up MFA Matrix (`LoA 1` vs. `LoA 2`)
Login-time MFA protects against account takeover; **Step-Up MFA** (`acr_values=loa-2`, fresh `auth_time <= 300s`, enforced in Phase 4.5 / Phase 8) protects against unlocked workstations and session hijacking on high-risk operations:

| Actor | High-Risk Operation / Endpoint | Required Assurance |
| :--- | :--- | :--- |
| **Admin / Revenue / Auditor** | Viewing or exporting financial & revenue reports (`GET /api/admin/analytics/**`, report downloads) | `LoA 2` (fresh TOTP/Passkey `<= 5m`) |
| **Auditor / Super Admin** | Inspecting security audit logs (`GET /api/admin/audit/**`) | `LoA 2` (fresh TOTP/Passkey `<= 5m`) |
| **Property Manager / Super Admin** | Creating/deleting employees, changing roles, transferring staff across hotels (`POST/PUT/DELETE /api/admin/employees/**`, `/api/admin/users/**`) | `LoA 2` (fresh TOTP/Passkey `<= 5m`) |
| **Front Desk / Manager** | Viewing unmasked guest PII (passport/ID, full address, contact details) | `LoA 2` (fresh TOTP/Passkey `<= 5m`) |
| **Property Manager / Super Admin** | Issuing refunds, voiding payments, updating property settings (`PUT /api/properties/**`) | `LoA 2` (fresh TOTP/Passkey `<= 5m`) |
| **Client (Guest)** | Redeeming high-value loyalty points (`>= 500 pts`), changing email/password, revoking devices, GDPR export/deletion | `LoA 2` (fresh TOTP/Passkey or password confirmation) |
