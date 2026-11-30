# CivicSnap

**Global Scenario-Aware Civic Triage**

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square)](https://www.typescriptlang.org/)
[![Live Demo](https://img.shields.io/badge/Demo-Vercel-23644B?style=flat-square)](https://civicsnap-chi.vercel.app/)
[![Interop](https://img.shields.io/badge/Format-Open311%20v2-0EA5E9?style=flat-square)](https://wiki.open311.org/GeoReport_v2/)

**Live demo:** [https://civicsnap-chi.vercel.app/](https://civicsnap-chi.vercel.app/)

CivicSnap turns one photograph of a civic or institutional hazard into a verified, deadline-bound case. A citizen captures a street, railway, hospital, campus, or utility problem; the app fingerprints the image on-device, reads the scene with AI vision, routes it to the concerned authority, intercepts 50 m duplicates, and tracks escalation until a closure photo proves the fix.

![Citizen triage flow screenshot — TODO: capture citizen flow](docs/screenshots/citizen-flow.png)
![Authority case card screenshot — TODO: capture authority inspector](docs/screenshots/authority-case-card.png)

## Problem statement

Citizen reports arrive through scattered channels without structured context. Recycled or prank photos erode dispatcher trust, while misrouted tickets wait at a municipality when a railway, hospital, or campus estate office owns the asset. Neighbours file duplicate complaints that split urgency instead of compounding it, and citizens rarely see whether fixes occur, so participation fades after the first report.

## Verified features

1. **Photo intake:** Capture or drag-and-drop upload, plus three offline demos (`Railway Platform`, `Hospital Internal`, `50 m Duplicate Merge`).
2. **Preprocessing:** Canvas resizes to `1024 px` max width JPEG (`0.7` quality) and computes a `9x8` 64-bit `dHash`.
3. **Anti-bluff checks:** Compares `dHash` (`<= 6` bits) to quarantine reused photos, pairs with AI authenticity scoring (`< 50` quarantined), and infers `live` vs `gallery` source.
4. **Privacy control:** Optional on-device canvas PII blur redacts central subjects.
5. **AI triage (`POST /api/analyze-issue`):** Outputs title, category, severity, scenario domain, visual audit, authenticity score, Tier-1 owner, SLA, USD estimate, and notice text.
6. **Scenario routing:** Covers municipal, educational, healthcare, transit/rail, highway, utility, residential/commercial, environment, and safety domains.
7. **3-tier ladder:** Internal authority shield holds municipal and public X dispatch at Tier 1 until SLA breach or public spillover triggers escalation.
8. **50 m deduplication:** Flags open same-category cases within `50 m` to merge (`+1 Citizen`, `+30 XP`, severity escalation) or file separately.
9. **Role-isolated portals:** Separates Citizen, Authority, and MP views; `CitizenProfileModal` exposes reporter Truth Probability to Authority and MP users.
10. **Trust layer:** Tracks XP, rank, Trust Score, Truth Probability, streaks, badges, and leaderboard.
11. **Dispatch outputs:** Editable letter, short notice, `mailto:` / X intents, and Open311 GeoReport v2 JSON.
12. **Multilingual:** `English`, `Hindi`, and `Bengali`.

## Innovation

- **Scenario-aware routing:** Instead of defaulting to city hall, the vision prompt pairs scene cues with Nominatim POI tags to pick the true Tier-1 owner—station master, hospital superintendent, or campus estate office.
- **Anti-bluff hashing and scoring:** Every upload is `dHash`-fingerprinted on-device to block reused media before remote calls; non-civic photos fail AI authenticity checks, quarantine automatically, and deduct XP and Trust Score.
- **50 m duplicate interception:** Haversine matching detects open same-category reports within `50 m`, turning duplicates into corroborations that escalate severity at `2+`, `3+`, and `5+` citizens.
- **Internal-authority escalation shield:** Institutional issues hold municipal and public X dispatch at Tier 1 during the internal SLA; SLA breaches or public spillover unlock Tier-2/Tier-3 escalation.
- **Multilingual intake:** Reporters select `English`, `Hindi`, or `Bengali`, and the API drafts both the formal letter and short notice in that language.
- **Visible trust loop:** Citizens earn XP for verified filings, merges, and Proof-of-Fix closures while bluffs lower Truth Probability, giving authorities a clear reliability metric.

## Process

```mermaid
flowchart LR
  A["1. Snap or Drop Photo"] --> B["2. Resize 1024px, dHash & PII Blur"]
  B --> C{"dHash Reuse <= 6?"}
  C -- "Yes" --> Q["Quarantine & Penalty"]
  C -- "No" --> D["3. POST /api/analyze-issue"]
  D --> E{"Authentic >= 50?"}
  E -- "No" --> Q
  E -- "Yes" --> F["4. Route Domain & 50m Check"]
  F --> G{"Open Match <= 50m?"}
  G -- "Merge" --> H["5a. Corroborate & Escalate"]
  G -- "New" --> I["5b. Open Tier-1 Ticket"]
  I --> J{"SLA Breached?"}
  J -- "Yes" --> K["6. Escalate Tier 2 / MP"]
  J -- "No" --> L["7. Authority Dispatch & Fix"]
  K --> L
  L --> M["8. Proof-of-Fix Closure (+25 XP)"]
```

1. Citizen captures or drops a photo (with optional GPS, venue, note, and language).
2. Browser resizes to `1024 px` JPEG, computes `dHash`, and optionally applies PII blur.
3. Reused `dHash` or failed AI authenticity quarantines the upload and deducts XP/Trust.
4. Verified triage assigns domain, Tier-1 authority, and SLA hours.
5. Client checks open same-category reports within `50 m` via Haversine distance.
6. Citizen merges (`+30 XP`) or files a new Tier-1 report (`+50 XP`).
7. Authority updates status, assigns crews, or escalates on SLA breach.
8. Proof-of-Fix after-photo closes the ticket as `Resolved` (`+25 XP`).

## Architecture and tech stack

```mermaid
flowchart TD
  UI["Next.js Client Views (Auth, Citizen, Authority, MP)"] --> IMG["Canvas API (1024px JPEG, dHash, PII Blur)"]
  UI --> LS["Browser localStorage (Reports, Profiles, XP)"]
  UI --> API["POST /api/analyze-issue (55s Timeout)"]
  API --> GEO["Nominatim Reverse Geocode (2s Timeout)"]
  API --> GEM["Gemini REST Cascade (3.5-lite -> 3.6 -> 3.8 -> 3.1-lite)"]
  GEM -- "Fallback" --> GROQ["Groq Vision (qwen/qwen3.8-27b)"]
```

- **Frontend:** Next.js 16 App Router, React 19 client components, TypeScript, Tailwind CSS v4, Lucide icons.
- **AI:** Multi-model Gemini REST cascade with Groq vision fallback via server route; browser never holds API keys.
- **Image processing:** Canvas API (`1024 px` JPEG, `9x8` `dHash`, privacy blur).
- **Data:** Browser `localStorage` for demo persistence; shared database is **planned**.
- **Interop & delivery:** Open311 GeoReport v2 JSON mapper; deployed on Vercel.

## Getting started

```bash
git clone https://github.com/sapghosh55-lab/Civicsnap.git
cd Civicsnap
npm install
# TODO: add .env.example to the repo; create .env.local with server-only keys
npm run dev
```

Open `http://localhost:3000`.

| Variable | Purpose | Required | Exposed to browser? |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Primary Gemini REST vision triage key | Yes (unless `GROQ_API_KEY` set) | No |
| `GROQ_API_KEY` | Fallback vision key (`qwen/qwen3.8-27b`) | No | No |

## API reference

`POST /api/analyze-issue` (`maxDuration = 60`; `55 s` client timeout) returns `400` on missing image, `413` over `4 MB` base64, or `502` with joined provider errors if all models fail.

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `imageBase64` | `string` | Yes | Base64 JPEG payload (data-URI prefix stripped) |
| `mimeType` | `string` | No | Defaults to `image/jpeg` |
| `lat` | `number \| null` | No | Latitude for Nominatim lookup |
| `lon` | `number \| null` | No | Longitude for Nominatim lookup |
| `manualLocation` | `string` | No | Manual venue, campus, or street |
| `userContextNote` | `string` | No | Optional scene note |
| `language` | `"English" \| "Hindi" \| "Bengali"` | No | Output language (default `English`) |

```json
{
  "analysis": {
    "isAuthenticIssue": true,
    "authenticityScore": 95,
    "bluffReason": "",
    "containsPii": false,
    "issueTitle": "Waterlogged Drain Crater on Main Road",
    "scenarioDomain": "MUNICIPAL_CIVIC",
    "isInternalJurisdiction": false,
    "isPublicSpillover": true,
    "category": "Road & Pothole",
    "severity": "High",
    "confidenceScore": 94,
    "tier1Authority": "Panihati Municipality Roads & Engineering Wing",
    "tier1ContactHint": "roads.panihati@municipal.gov.in",
    "tier1SlaHours": 24,
    "tier2Authority": "KMDA Arterial Roads Directorate",
    "tier3Oversight": "Office of the Member of Parliament",
    "visualEvidence": "Two-sentence objective audit of hazard scale and risk.",
    "estimatedBudgetUsd": 650,
    "formalSubject": "URGENT: Waterlogged Drain Crater",
    "formalComplaint": "Three-paragraph letter addressed to Tier-1 authority.",
    "publicOrInternalNotice": "Under-260-char notice."
  },
  "resolvedLocation": "BT Road, Panihati",
  "countryRegion": "West Bengal, India",
  "modelUsed": "gemini-3.5-flash-lite"
}
```

## Current limitations and ethics

Reports, sessions, and profiles live in browser `localStorage`, making the demo single-browser by design. AI vision classifications serve as decision support alongside the visual audit and confidence score, never replacing field inspection. On-device PII blur applies a central mask; production use requires consent, media retention expiry, and bluff-flag appeals.

## Scalability and roadmap

Production readiness requires a shared database with row-level access, authenticated role providers, a per-report audit log, queued AI calls with retry and cost caps, configurable city jurisdictions and SLAs, media expiry, load-tested reads, and a single-district pilot.

## Future impact

No real-world impact metrics have been measured yet. A pilot will track median report-to-owner routing time, `50 m` duplicate merge share, Proof-of-Fix closure rate, and repeat participation.

## Repository structure

- `app/` — Root layout, error boundary, role-isolated shell (`page.tsx`), and `api/analyze-issue/route.ts`.
- `components/` — `AuthIngress.tsx`, `CitizenWorkspace.tsx`, `AuthorityWorkspace.tsx`, `MpWorkspace.tsx`, `CitizenProfileModal.tsx`.
- `lib/` — `schema.ts`, `geo.ts`, `imageUtils.ts`, `gamification.ts`, `seedData.ts`, `uiHelpers.ts`.
- `public/` — Static SVG assets.

## Team

**Lappu Codebazz** — Saptarshi Ghosh, Sounak Sarkar, Agnidipta Sarkar, Souvik Ghosh.

## Licence and acknowledgements

- **Licence:** TODO — specify licence (e.g., MIT or Apache-2.0).
- **Acknowledgements:** OpenStreetMap Nominatim, Google Gemini and Groq vision APIs, Next.js, and Lucide.
