# PL-02 Passport Authentication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide the approved Passport-backed customer authentication/session slice while continuing to decide access from current database grants.

**Architecture:** Passport authenticates the existing Laravel `User` principal. Identity owns an explicit, one-to-one link from that principal to its `CustomerAccount`; protected API resources resolve current account/company and scoped grants on every request. Project labels remain a read-only Projects-module interface, so Identity neither imports a Projects model nor writes its tables.

**Tech Stack:** Laravel 13, Laravel Passport, OAuth2 Authorization Code + PKCE S256, password grant, PHPStan, PHPUnit.

**Spec:** `specs/021-company-accounts-access/brief.md`

## Global Constraints

- Laravel Passport; email/password sign-in; OAuth2 Authorization Code with PKCE S256; short-lived JWT access tokens; revocable rotating refresh tokens.
- Token lifetimes are environment-configured and explicitly not production defaults until owner review.
- Next.js keeps credentials server-side; this API exposes no browser-readable token cookie.
- JWT claims authenticate a principal only; current customer account, company status, grants, appointments, and project references are rechecked from authoritative sources.
- No key, OAuth client, provider activation, production default, commit, push, merge, or deployment.

## Review Focus

- A revoked Passport access token or refresh token must deny `/me` and project paths immediately.
- An expired token must deny protected paths even when the Identity grant remains active.
- A token linked to a disabled account/company must not authenticate project access.
- The same customer account without a current matching project grant must receive a non-disclosing denial.
- A missing or mismatched PKCE verifier must not exchange an authorization code.

---

### Task 1: Passport and Identity principal configuration

**Files:**
- Modify: `apps/api/composer.json`, `apps/api/composer.lock`, `apps/api/app/Models/User.php`, `apps/api/config/auth.php`, `apps/api/app/Providers/AppServiceProvider.php`
- Create: `apps/api/database/migrations/*_create_customer_account_login_identities_table.php`
- Test: `apps/api/tests/Feature/IdentityAccess/PassportAuthenticationTest.php`

**Interfaces:**
- Produces Passport `api` guard and `CustomerAccountLoginIdentityRepository::findCustomerAccountIdForUser(int $userId): ?string`.

- [ ] Write failing tests for a bearer-authenticated mapped user and a denied unmapped user.
- [ ] Run the focused test and confirm it fails before Passport/mapping implementation exists.
- [ ] Add Passport, model trait/interface, API guard, configurable lifetimes, and Identity-owned mapping persistence. Do not create keys or OAuth clients in source.
- [ ] Run focused tests and confirm they pass.

### Task 2: Current authorization API

**Files:**
- Create: `apps/api/app/Modules/IdentityAccess/{Http,Services,Repositories}/...`
- Modify: `apps/api/routes/api.php`, `apps/api/app/Modules/IdentityAccess/Providers/IdentityAccessServiceProvider.php`
- Test: `apps/api/tests/Feature/IdentityAccess/PassportAuthenticationTest.php`

**Interfaces:**
- Consumes: Passport authenticated `User`, login identity mapping, `ScopedAccessPolicy`.
- Produces: `GET /api/v1/me`, `GET /api/v1/projects/{projectId}` guarded by `auth:api` and current DB facts.

- [ ] Write failing tests for unauthenticated, revoked, and current-grant permitted/denied requests.
- [ ] Run focused tests and confirm failure.
- [ ] Implement thin controllers and a current-authority service that resolves the mapping and invokes the existing scoped policy; never read token scopes as business permissions.
- [ ] Run focused tests and confirm pass.

### Task 3: OAuth grants, rotation, and PKCE test profile

**Files:**
- Create: `apps/api/tests/Feature/PassportGrantFlowTest.php`, test-only Passport key/client setup helpers
- Modify: `apps/api/app/Providers/AppServiceProvider.php`, `specs/021-company-accounts-access/brief.md`

**Interfaces:**
- Consumes: Passport OAuth endpoints and configured test clients.
- Produces: password login, authorization-code PKCE S256 exchange, refresh rotation/revocation, and logout revocation evidence.

- [ ] Write failing grant-flow tests for password authentication, PKCE mismatch, refresh replay/revocation, and logout.
- [ ] Run focused tests and confirm failure.
- [ ] Enable Passport password grant and configure only environment-derived lifetimes. Add an Identity logout use case that revokes the current access and refresh token.
- [ ] Run focused tests and confirm pass.

### Task 4: Verification and recorded profile

**Files:**
- Modify: `specs/021-company-accounts-access/brief.md`
- Create: `specs/021-company-accounts-access/auth-profile.md`

- [ ] Record the approved package/grant/transport profile, non-production TTL requirement, generated-key/client boundary, and unresolved Next.js BFF implementation dependency.
- [ ] Run focused tests, full API suite, Pint, PHPStan, contract validation, and applicable web static checks.
- [ ] Record exact results and remaining MySQL/local-runtime limitations; leave the branch uncommitted for independent review.
