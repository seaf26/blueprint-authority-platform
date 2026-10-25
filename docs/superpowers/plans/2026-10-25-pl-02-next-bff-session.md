# PL-02 Next BFF Session Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a server-side Next.js BFF session boundary for Passport without exposing OAuth credentials to browser JavaScript.

**Architecture:** Laravel Identity owns encrypted credential records addressed by a random opaque session handle, and accepts server-to-server requests only with a deployment-configured BFF secret. Next route handlers exchange or refresh Passport credentials server-side, write only an HttpOnly opaque cookie, and use a separate CSRF cookie/token for cookie-authenticated mutations.

**Tech Stack:** Laravel 13, Passport, Next.js 16 route handlers, Node crypto, PHPUnit, Node test runner.

**Spec:** `specs/021-company-accounts-access/auth-profile.md`

## Global Constraints

- Never return or persist raw access/refresh tokens in browser JavaScript, localStorage, or browser-readable cookies.
- Use an opaque `HttpOnly`, `Secure`, `SameSite` browser session cookie and enforce Origin plus CSRF validation on authenticated mutations.
- Store Passport credentials encrypted in Identity-owned persistence; do not write foreign module tables.
- Keep client IDs, BFF secret, API URL, and all production TTLs deployment-configured with no production defaults.
- No dependency additions, keys, clients, commit, push, merge, deploy, or shared-browser use.

## Review Focus

- A leaked opaque handle cannot disclose raw tokens from an API response.
- A missing, foreign, or replayed CSRF token cannot refresh or logout a session.
- Refresh token replacement is atomic; the old encrypted refresh token cannot be restored after rotation.
- Callback state is one-use and bound to the HttpOnly authorization transaction cookie.
- Missing deployment secret rejects BFF API access rather than using a default.

### Task 1: Identity-owned BFF session store

**Files:** API Identity migration, models, repository/service, internal BFF controllers/middleware; PHPUnit feature tests.

**Interfaces:** Store opaque-handle hashes and Laravel-encrypted Passport credentials; create/update/read/destroy methods are available only to Next through an explicit shared-secret boundary.

- [ ] Write feature tests for encrypted persistence, no-token API payloads, secret rejection, rotation replacement, and revocation on deletion.
- [ ] Run the focused test red.
- [ ] Implement the migration, store interface, service transaction, and internal endpoints.
- [ ] Run the focused test green.

### Task 2: Next BFF route handlers

**Files:** `apps/web/src/server/auth/*`, `apps/web/src/app/api/auth/{login,authorize,callback,refresh,logout,session}/route.ts`, Node tests.

**Interfaces:** `BffSessionStore` calls the internal API only from server modules. Route handlers set opaque session/CSRF cookies, enforce Origin and double-submit CSRF on mutation, and return no OAuth token fields.

- [ ] Write Node tests for cookie flags, no credential leakage, unauthorized session, login/callback state, refresh rotation, logout, and CSRF denial.
- [ ] Run the focused test red.
- [ ] Implement server-only API client, route helpers, and route handlers with injected fetch/crypto seams.
- [ ] Run focused tests green.

### Task 3: Profile and verification

- [ ] Update the PL-02 auth profile with BFF secret/configuration and operation boundary.
- [ ] Run focused/full API tests, Pint, PHPStan, contract validation, web Node tests, and applicable web checks.
- [ ] Leave all changes uncommitted for independent verification.
