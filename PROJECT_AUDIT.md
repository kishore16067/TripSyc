# TripSyc Technical Audit Report

**Audit Date:** 2026-12-28  
**Scope:** Read-only full-stack technical audit of the TripSyc repository (`c:\Users\panne\OneDrive\Desktop\New folder`). No application files were modified during this audit.

---

## Executive Summary

TripSyc is a full-stack travel planning application built with:
- **Frontend:** Multi-page static HTML/CSS/Vanilla JS (`index.html`, `dashboard.html`, `planner.html`, `stays.html`, `memories.html`, `eco.html`, `explore.html`, `currency.html`, `translator.html`, `hidden-gems.html`, `trip.html`, `create-trip.html`, `login.html`, `profile.html`).
- **Backend:** Node.js + Express 5 (`backend/src/app.js`), Zod validation, Multer file uploads, Prisma ORM (`@prisma/client` + `@prisma/adapter-better-sqlite3`) with SQLite (`backend/database/tripsyc.db`).
- **Test Suite:** 27 of 28 backend tests pass (`npm test` in `backend/`); 1 test fails (`dashboard.html should include Smart Planner navigation`).

The core backend architecture (auth, Prisma schema, rate limiting, Zod validation, stays, memories, eco tracker, planner) is well-structured, **but** the repository has several critical/high issues around broken frontend features (`hidden-gems.html`), unresolved Git merge conflicts (`README.md`), Render deployment configuration (`render.yaml`), static file exposure (`express.static`), and stray/duplicate files in the root directory.

---

## Verified Issues & Findings

### Critical Severity

#### 1. `hidden-gems.html` is broken due to missing CSS, JS, and data files (Verified Bug)
- **Affected File:** `hidden-gems.html` (and missing `hidden-gems.css`, `hidden-gems.js`, `data/hidden-gems.js`)
- **Issue Description:** `hidden-gems.html` references `hidden-gems.css`, `data/hidden-gems.js`, and `hidden-gems.js`, none of which exist in the repository. Additionally, `20261207_add_hidden_gems.sql` exists in the root directory, but there is no `HiddenGem` model in `backend/prisma/schema.prisma` and no `/api/hidden-gems` route in `backend/src/app.js`.
- **Why it matters:** Navigating to `hidden-gems.html` results in 404 console errors for all three assets and a completely unstyled, non-functional page.
- **Recommended Solution:** Either restore/implement `hidden-gems.css`, `hidden-gems.js`, `data/hidden-gems.js` (and the corresponding Prisma model/API route if backend-backed), or remove `hidden-gems.html` from navigation until ready.

#### 2. Unresolved Git merge conflict markers in `README.md` (Verified Bug)
- **Affected File:** `README.md` (lines 1, 142, 144)
- **Issue Description:** `README.md` contains unresolved Git conflict markers (`<<<<<<< HEAD`, `=======`, `>>>>>>> 88dd097650f2355bc83da4082615cf183ba352a3`).
- **Why it matters:** Documentation is corrupted and indicates an incomplete merge.
- **Recommended Solution:** Resolve the conflict in `README.md` and remove all conflict markers.

---

### High Severity

#### 3. Static file server exposes the entire repository root, including `backend/` (Verified Security Risk)
- **Affected File:** `backend/src/app.js` (lines 10, 54)
- **Issue Description:** `webRoot` is `path.resolve(__dirname, "../..")` (the repository root) and is served directly via `app.use(express.static(webRoot, { dotfiles: "ignore", index: "index.html" }))`.
- **Why it matters:** While `dotfiles: "ignore"` blocks `.env` and `.git`, Express still serves `backend/database/tripsyc.db`, `backend/src/**`, `backend/package.json`, `render.yaml`, `docker-compose.yml`, and `*.txt` files if requested directly over HTTP.
- **Recommended Solution:** Move frontend static assets into a dedicated `public/` or `frontend/` directory and serve only that directory via `express.static`.

#### 4. Render deployment configuration (`render.yaml`) has incompatible disk/plan and missing DB migration (Verified Deployment Bug)
- **Affected File:** `render.yaml` (lines 6–8, 36–39)
- **Issue Description:**
  1. `plan: free` is combined with a `disk:` mount (`tripsyc-db`). Render does not support persistent disks on the `free` plan.
  2. `buildCommand: cd backend && npm install && npx prisma generate` does not run `prisma db push` or `prisma migrate deploy`, so a fresh Render disk will have an empty SQLite file without tables.
- **Why it matters:** Deployment to Render will fail or boot without database tables.
- **Recommended Solution:** Upgrade `plan` to `starter` (or higher) if using a persistent disk, and run `npx prisma migrate deploy` (or `npx prisma db push`) at startup before `node server.js`.

#### 5. Failing backend test: `dashboard.html` missing Smart Planner navigation (Verified Bug)
- **Affected File:** `dashboard.html`, `backend/test/server.test.js` (line 84)
- **Issue Description:** `npm test` in `backend/` fails 1 of 28 tests: `AssertionError [ERR_ASSERTION]: dashboard.html should include Smart Planner navigation`. While `planner.html` is linked in `trip.html`, `stays.html`, `eco.html`, `memories.html`, `explore.html`, `currency.html`, `create-trip.html`, and `profile.html`, it is missing from `dashboard.html`.
- **Why it matters:** Users on `dashboard.html` cannot navigate to Smart Planner, and CI/test suites fail.
- **Recommended Solution:** Add the `planner.html` ("Smart Planner") link to `dashboard.html` navigation.

---

### Medium Severity

#### 6. `docker-compose.yml` is mismatched with the SQLite backend (Verified Configuration Drift)
- **Affected File:** `docker-compose.yml`, `backend/prisma/schema.prisma`
- **Issue Description:** `docker-compose.yml` provisions `postgres:17-alpine`, whereas `backend/prisma/schema.prisma` is configured for `provider = "sqlite"` using `@prisma/adapter-better-sqlite3`.
- **Why it matters:** Running `docker-compose up` starts an unused Postgres container and misleads developers about the database engine.
- **Recommended Solution:** Remove `docker-compose.yml` if SQLite is the intended database, or document it clearly if a Postgres migration is planned.

#### 7. Duplicate and stray files in the repository root (Verified Code Hygiene Issue)
- **Affected Files:**
  - `chatbot-js.txt`, `currency-js.txt`, `explore-js.txt`, `translator-js.txt`
  - `email.service.js`, `email.service.test.js`, `trip.schema.js`, `trips.controller.js`, `trips.routes.js`, `env.js` (all duplicated or superseded by `backend/src/...` and `backend/test/...`)
  - `20261207_add_hidden_gems.sql` (unapplied SQL file in root)
- **Why it matters:** Increases confusion, bloats the repository, and risks developers editing the wrong file.
- **Recommended Solution:** Archive or remove the root-level `.txt` backups and duplicate backend files after verifying nothing imports them.

#### 8. Local `.env` and `backend/.env` contain populated `RESEND_API_KEY` values (Potential Risk / Hygiene)
- **Affected Files:** `.env`, `backend/.env`
- **Issue Description:** Both `.env` and `backend/.env` exist on disk with a 36-character `RESEND_API_KEY` (actual values not printed). Neither file is tracked by Git (`git ls-files` returned empty) and both are listed in `.gitignore`.
- **Why it matters:** Having duplicate `.env` files in both root and `backend/` can cause configuration confusion, and if `.gitignore` is ever bypassed or the folder is zipped/shared, secrets could be exposed.
- **Recommended Solution:** Keep only `backend/.env` locally, ensure `.env` is never included in zip archives shared externally, and rotate `RESEND_API_KEY` if the zip was shared.

---

### Low Severity

#### 9. Duplicate `/api/health` route registration (Verified Minor Issue)
- **Affected File:** `backend/src/app.js` (lines 32–38)
- **Issue Description:** `app.get("/api/health", ...)` is defined at line 32, and `app.use("/api/health", require("./routes/health.routes"))` is mounted at line 38.
- **Why it matters:** Minor redundancy; `app.get("/api/health")` intercepts `/api/health` before `health.routes.js` unless `health.routes.js` only defines `/ready`.
- **Recommended Solution:** Consolidate `/api/health` into `backend/src/routes/health.routes.js`.

---

## Summary of Project Condition

- **Backend & Database:** Solid foundation. Prisma SQLite schema, Zod validation, bcryptjs + opaque session token hashing, rate limiting, and 27/28 tests pass.
- **Frontend:** Most core pages (`index.html`, `planner.html`, `stays.html`, `memories.html`, `eco.html`, `translator.html`, `currency.html`, `trip.html`) have valid asset references. However, `hidden-gems.html` is broken (3 missing files) and `dashboard.html` is missing the Smart Planner link.
- **Deployment & Repo Hygiene:** `render.yaml` needs plan/migration fixes, `express.static` should not serve the repo root, `README.md` has unresolved merge conflicts, and root-level stray/duplicate files should be cleaned up.
