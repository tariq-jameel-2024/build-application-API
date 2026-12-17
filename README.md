# Build Application API (Simulated Recruitment Portal)

A clean, local-first Node.js + Express REST API built for a simulated recruitment portal internship task (**"Build application API"**). All records, identifiers, and workflows use **100% synthetic and fictional data**—no real personal data, customer records, credentials, or secrets are stored or processed.

---

## Table of Contents

1. [Project Overview & Architecture](#project-overview--architecture)
2. [Original-to-Output Workflow](#original-to-output-workflow)
3. [Data Dictionary, Field Definitions & Assumptions](#data-dictionary-field-definitions--assumptions)
4. [Quick Start (Local Setup & Run Steps)](#quick-start-local-setup--run-steps)
5. [API Endpoint Reference](#api-endpoint-reference)
6. [Validation & Observed Test Evidence](#validation--observed-test-evidence)
7. [Limitations](#limitations)

---

## Project Overview & Architecture

```text
build-application-API/
├── data/
│   ├── original/                      # Read-only preserved copies of supplied inputs
│   │   ├── data-dictionary.csv
│   │   ├── mock-input.json
│   │   ├── practice-data.csv
│   │   └── validation-template.csv
│   └── working/
│       └── applications.json          # Mutable working JSON store seeded from original data
├── scripts/
│   ├── seed.js                        # Seeds or resets data/working/applications.json
│   └── verify-api.js                  # Live HTTP verification (T01-T03) & CSV evidence writer
├── src/
│   ├── config/constants.js            # Canonical paths, required fields, and allowed enums
│   ├── routes/applications.js         # Express router for /applications endpoints
│   ├── services/applicationService.js # Business rules, filtering, duplicate/404 handling
│   ├── store/applicationStore.js      # Atomic JSON file persistence with in-process write queue
│   ├── utils/validation.js            # Strict input validation (missing/empty, enums, dates)
│   ├── app.js                         # Express app factory and error-handling middleware
│   └── server.js                      # Local HTTP server entrypoint (127.0.0.1:3000)
├── tests/
│   └── api.test.js                    # Automated integration tests (node --test)
├── validation/
│   └── validation-results.csv         # Populated validation results from live API execution
├── validation-template.csv            # Populated root copy of validation results
└── package.json
```

---

## Original-to-Output Workflow

```text
[Original Inputs (Untouched)]
  data/original/practice-data.csv (24 synthetic rows)
  data/original/mock-input.json   (24 synthetic JSON objects)
  data/original/data-dictionary.csv
  data/original/validation-template.csv
        │
        ▼  (npm run seed — verifies CSV/JSON parity & copies without modifying originals)
[Working Store]
  data/working/applications.json
        │
        ▼  (npm start — Express REST API on http://127.0.0.1:3000)
[API Endpoints]
  POST /applications
  GET  /applications
  GET  /applications/:id
  GET  /applications/:id/status
  PATCH /applications/:id/status
        │
        ▼  (npm run verify — runs T01, T02, T03 against live server)
[Validation Evidence]
  validation/validation-results.csv
  validation-template.csv
```

1. **Preserve originals**: The four supplied files in `data/original/` are never written to by the API or scripts.
2. **Seed working store**: `scripts/seed.js` verifies that `practice-data.csv` and `mock-input.json` match and copies the 24 synthetic records into `data/working/applications.json`.
3. **Serve & mutate safely**: The API reads and writes only `data/working/applications.json` using temporary files + atomic rename (`_writeAtomic`) and an in-process write queue (`_enqueue`).
4. **Verify & record**: `scripts/verify-api.js` executes `T01`, `T02`, and `T03` against the running HTTP server and records actual status codes, payloads, and outcomes in `validation/validation-results.csv` and `validation-template.csv`.

---

## Data Dictionary, Field Definitions & Assumptions

From `data/original/data-dictionary.csv`:

| Field | Type / Format | Meaning / Unit | Allowed Values / Rules |
|---|---|---|---|
| `application_id` | String | Synthetic identifier; preserved as text | Required, non-empty string, unique (e.g., `APPLICATION-0001`). Duplicate returns `409`. |
| `role` | String (enum) | Role; fictional practice value | Required; one of `owner`, `agent`, `requester`. |
| `status` | String (enum) | Status; fictional practice value | Required; one of `open`, `pending`, `closed`. |
| `submitted_date` | String | ISO date/time or practice label | Required; supports practice labels (`Submitted Date 1` .. `Submitted Date N`) and ISO 8601 date/time strings (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm:ssZ`). |
| `reviewer_role` | String (enum) | Reviewer role; fictional practice value | Required; one of `recruiter`, `viewer`. |

### Key Assumptions & Design Decisions

1. **`submitted_date` format compatibility**: `data-dictionary.csv` defines `submitted_date` as `ISO date/time`, whereas `practice-data.csv` and `mock-input.json` contain string labels `"Submitted Date 1"` through `"Submitted Date 5"`. To stay faithful to both the supplied dataset and the data dictionary, `isValidSubmittedDate` in `src/utils/validation.js` explicitly accepts:
   - Practice labels matching `^Submitted Date [1-9]\d*$` (e.g., `"Submitted Date 1"`), **and**
   - Valid ISO 8601 calendar dates (`YYYY-MM-DD`) and timestamps (`YYYY-MM-DDTHH:mm:ss(.sss)?(Z|±HH:mm)`), rejecting impossible calendar dates like `2026-02-30`.
2. **Strict missing/empty handling**: Missing keys, `null`, `undefined`, non-string values, or whitespace-only strings are **never** silently filled or coerced. Any missing or empty required field triggers HTTP `400` with a clear error message.
3. **Strict enum matching**: Enum fields (`role`, `status`, `reviewer_role`) are matched case-sensitively against the exact lowercase synthetic values observed in `practice-data.csv` and `mock-input.json`.

---

## Quick Start (Local Setup & Run Steps)

### Prerequisites
- **Node.js** (v20+ recommended; verified on Node `v26.13.0` and npm `11.20.0`)

### 1. Install dependencies
```bash
npm install
```

### 2. Seed the working store
Creates `data/working/applications.json` from `data/original/mock-input.json` if it does not already exist:
```bash
npm run seed
```
To reset the working store back to the original 24 synthetic records at any time:
```bash
npm run seed:force
```

### 3. Run the automated integration tests
Runs `tests/api.test.js` using Node's built-in test runner against an isolated temporary store (does not alter `data/working/applications.json`):
```bash
npm test
```

### 4. Start the local API server
```bash
npm start
```
The server binds to `http://127.0.0.1:3000` (override port with `PORT=4000 npm start`).

### 5. Run live validation against the running server
In a second terminal (while `npm start` is running; reset first with `npm run seed:force` if re-running `T01` for `APPLICATION-0025`):
```bash
npm run verify
```

---

## API Endpoint Reference

Base URL: `http://127.0.0.1:3000`

### 1. Health Check — `GET /health`
Returns service readiness and confirms local-first synthetic mode.

**Response (`200 OK`)**:
```json
{
  "status": "ok",
  "service": "build-application-api",
  "mode": "local-first-synthetic"
}
```

---

### 2. Create Application — `POST /applications`
Validates all 5 required fields, enforces `application_id` uniqueness, persists the record to `data/working/applications.json`, and returns the created object.

**Request (`201 Created`)**:
```bash
curl -s -X POST http://127.0.0.1:3000/applications \
  -H "Content-Type: application/json" \
  -d '{
    "application_id": "APPLICATION-0025",
    "role": "requester",
    "status": "pending",
    "submitted_date": "2026-12-16T15:30:00Z",
    "reviewer_role": "recruiter"
  }'
```
**Response (`201 Created`)**:
```json
{
  "application_id": "APPLICATION-0025",
  "role": "requester",
  "status": "pending",
  "submitted_date": "2026-12-16T15:30:00Z",
  "reviewer_role": "recruiter"
}
```

**Error Responses**:
- `400 Bad Request` — Missing/empty fields, invalid JSON, invalid enum value, or invalid `submitted_date`:
  ```json
  {
    "error": "Validation failed: Missing required field 'reviewer_role'.",
    "details": {
      "errors": ["Missing required field 'reviewer_role'."]
    }
  }
  ```
- `409 Conflict` — Duplicate `application_id`:
  ```json
  {
    "error": "Application with application_id 'APPLICATION-0001' already exists."
  }
  ```

---

### 3. List Applications — `GET /applications`
Returns all synthetic application records with optional query filtering by `status`, `role`, and/or `reviewer_role`.

**Examples**:
```bash
curl -s http://127.0.0.1:3000/applications
curl -s "http://127.0.0.1:3000/applications?status=open&role=owner&reviewer_role=recruiter"
```

**Response (`200 OK`)**:
```json
{
  "count": 3,
  "filters": {
    "status": "open",
    "role": "requester"
  },
  "applications": [
    {
      "application_id": "APPLICATION-0018",
      "role": "requester",
      "status": "open",
      "submitted_date": "Submitted Date 3",
      "reviewer_role": "recruiter"
    }
  ]
}
```
Invalid query filter values (e.g., `?status=archived`) return `400 Bad Request`.

---

### 4. Get Single Application — `GET /applications/:id`
Returns the full synthetic record for `:id`, or `404 Not Found` if it does not exist.

---

### 5. Get Application Status — `GET /applications/:id/status`
Returns the `application_id` and current `status`.

```bash
curl -s http://127.0.0.1:3000/applications/APPLICATION-0025/status
```
**Response (`200 OK`)**:
```json
{
  "application_id": "APPLICATION-0025",
  "status": "pending"
}
```
Returns `404 Not Found` if `:id` is not in the working store.

---

### 6. Update Application Status — `PATCH /applications/:id/status`
Validates the new `status` (`open`, `pending`, `closed`), updates the working store, and returns the updated record.

```bash
curl -s -X PATCH http://127.0.0.1:3000/applications/APPLICATION-0025/status \
  -H "Content-Type: application/json" \
  -d '{"status": "open"}'
```
**Response (`200 OK`)**:
```json
{
  "application_id": "APPLICATION-0025",
  "role": "requester",
  "status": "open",
  "submitted_date": "2026-12-16T15:30:00Z",
  "reviewer_role": "recruiter"
}
```
Returns `400 Bad Request` for missing/empty/invalid `status`, or `404 Not Found` if `:id` does not exist.

---

## Validation & Observed Test Evidence

Live validation results are stored in [validation/validation-results.csv](validation/validation-results.csv) and [validation-template.csv](validation-template.csv).

| Test ID | Test Case | Expected | Observed | Result |
|---|---|---|---|---|
| `T01` | Normal input | `POST` returns `201`, `GET /:id/status` returns `200`, `PATCH /:id/status` returns `200` with updated status, filtered `GET` includes created record | `POST 201`, `GET status 200 (pending)`, `PATCH 200 (open)`, filtered `GET 200 (count=3)` | `PASS` |
| `T02` | Missing or empty input | Missing or empty required fields rejected with `400` without silently filling defaults; store count unchanged | Missing `reviewer_role` -> `400`; empty `role` -> `400`; store count `25 -> 25` | `PASS` |
| `T03` | Constraint violation | Invalid enums rejected with `400`; duplicate `application_id` rejected with `409`; invalid `PATCH` status rejected with `400`; working store uncorrupted | Invalid `role: "admin"` -> `400`; duplicate `APPLICATION-0001` -> `409`; invalid `status: "approved"` -> `400`; store byte-identical before/after | `PASS` |

---

## Limitations

- **Single-node local storage**: Uses a local JSON file (`data/working/applications.json`) with an in-process write queue. It is not intended for multi-process or distributed horizontal scaling without migrating `ApplicationStore` to a database (e.g., SQLite or PostgreSQL).
- **No authentication/authorization**: Designed strictly as a local-first simulation with synthetic data; production deployments would require authentication, RBAC tied to `role`/`reviewer_role`, rate limiting, and audit logging.
- **No delete or bulk-import endpoints**: Only creation, listing/filtering, and status read/update endpoints are implemented as specified.
