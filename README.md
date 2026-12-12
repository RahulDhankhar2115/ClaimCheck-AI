# ClaimCheck AI — Smart Product Warranty & Claim Verification Platform

> **"Smarter Verification. Confident Decisions."**  
> Full-stack AI & rule-based warranty, invoice, and asset claim verification platform built with Next.js 16, React 19, TypeScript, Prisma, SQLite, Sharp, Tesseract.js, and pdf-lib.

---

## Key Capabilities

- **Multi-Category Asset & Ownership Verification (20+ Categories):** Supports smartphones (`IMEI` with Luhn validation), laptops, televisions, home appliances, **vehicles** (`VIN` / `RC Registration Plate` / `Engine Number`), **jewellery** (`BIS Hallmark HUID`, purity, gross weight), watches, medical devices, industrial tools, and more.
- **Local Document Processing Pipeline:**
  - Magic-byte and MIME validation (`PDF`, `PNG`, `JPEG` up to `10 MB`)
  - Image preprocessing via **Sharp**
  - Offline OCR via **Tesseract.js** (`eng.traineddata`) and direct PDF text-layer extraction via **pdfjs-dist**
  - Retailer signature & GSTIN detection, plus user-editable extracted invoice fields before running verification
- **Explainable Verification Engine (3 Honest Outcomes):**
  - `VERIFIED` — Invoice fields, identifiers, and warranty rules align
  - `FLAGGED` — Specific inconsistency detected with evidence (flagging highlights discrepancies without falsely accusing fraud)
  - `MANUAL REVIEW` — Low OCR clarity or missing serial/identifier requires human verification
- **Warranty Lifecycle & Executive PDF Reports:**
  - Dynamic warranty expiry and remaining-day tracking (`Active`, `Expiring Soon`, `Expired`, `Not Started`)
  - Downloadable verification PDF reports generated via **pdf-lib**
- **Operational Dashboard & Analytics:** Real-time SQLite-backed KPIs, Warranty Health Score ring, Recharts trends, status distribution, OCR quality breakdown, and CSV/JSON export.
- **Hardened Authentication & Data Isolation:** `scrypt` password hashing with random per-user salts, opaque 256-bit `httpOnly` cookie sessions (only SHA-256 digests stored in DB), 5-attempt lockout protection, CSRF origin checks, Content-Security-Policy headers, and strict per-user (`userId`) scoping.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Framework & Server** | Next.js 16 (App Router), Node.js `>=20`, TypeScript 5 |
| **Frontend UI** | React 19, Tailwind CSS v4, Radix UI / shadcn/ui, Framer Motion, Recharts, Lucide Icons |
| **Backend APIs** | Next.js Route Handlers (`src/app/api/**`), Zod validation |
| **Database & ORM** | SQLite (`db/custom.db`) + Prisma ORM 6 (`prisma/schema.prisma`, PostgreSQL-ready) |
| **Document AI & PDF** | `sharp` (preprocessing), `tesseract.js` (`eng.traineddata` OCR), `pdfjs-dist` (PDF reader), `pdf-lib` (PDF reports) |
| **Security** | Node `crypto` (`scrypt`, `timingSafeEqual`, SHA-256 sessions), CSP headers, rate limiting & account lockout |

---

## Quick Start (Run Locally After Cloning)

### Prerequisites
- **Node.js 20+** and **npm**

### 1. Clone the repository
```bash
git clone https://github.com/RahulDhankhar2115/ClaimCheck-AI.git
cd ClaimCheck-AI
```

### 2. Install dependencies
```bash
npm install
```

### 3. Configure environment & initialize SQLite database
```bash
npm run setup
```
*(This creates `.env` from `.env.example`, ensures `db/` and `uploads/` folders exist, and runs `npx prisma db push` to create `db/custom.db`.)*

### 4. Start the development server
```bash
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser:
1. Click **Create Account** (or **Demo Account** / **Load Demo Data** inside the Dashboard after registering) to explore pre-populated products, invoices, warranty alerts, and verification reports.
2. You can also test uploading sample invoice [sample_invoices/amazon_hp_victus_invoice.pdf](sample_invoices/amazon_hp_victus_invoice.pdf) in the **New Verification** wizard.

---

## Project Structure

```text
ClaimCheck-AI/
├── prisma/
│   └── schema.prisma         # Relational schema (User, Session, Product, Invoice, WarrantyRecord, VerificationRecord, AuditLog...)
├── public/                   # Static brand assets (logo.svg, robots.txt)
├── sample_invoices/          # Sample PDF invoice for quick verification testing
├── src/
│   ├── app/
│   │   ├── api/              # REST API Route Handlers (auth, verification, products, warranties, dashboard, reports, export)
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── app-shell/        # Sidebar, Topbar, Theme Toggle, Command Palette (Ctrl+K)
│   │   ├── settings/         # Security, Account Overview, Data Export/Reset panels
│   │   ├── ui/               # Accessible Radix/shadcn components
│   │   └── views/            # Dashboard, Verification Wizard, History, Registry, Warranties, Analytics, Login, Landing
│   └── lib/
│       ├── server/           # Auth, Upload Pipeline, Sharp/Tesseract OCR Extraction, Verification Engine, PDF Generator
│       ├── db.ts             # Prisma client singleton
│       └── types.ts          # Shared TypeScript contracts & 20+ category profiles
├── eng.traineddata           # Local Tesseract English OCR model data
├── .env.example              # Environment template (DATABASE_URL)
├── next.config.ts            # CSP & security headers configuration
└── package.json
```

---

## Main API Endpoints

- `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/session`
- `POST /api/verification/upload` — Document upload, Sharp preprocessing, Tesseract OCR / PDF parsing & field extraction
- `POST /api/verification/analyze` — Rule-based product comparison, identifier validation, warranty math & report persistence
- `GET /api/verification/history` · `GET/DELETE /api/verification/[id]`
- `GET/POST /api/products` · `GET/PUT/DELETE /api/products/[id]`
- `GET/POST /api/warranties` · `GET /api/dashboard/summary` · `GET /api/dashboard/analytics`
- `GET /api/reports/[id]/pdf` — Executive verification report PDF download
- `POST /api/demo/seed` · `POST /api/demo/clear` · `GET /api/export`

---

## Author

- **Rahul Dhankhar** — B.Tech CSE (Artificial Intelligence & Machine Learning), Roll No. `2401301151`
- GitHub: [@RahulDhankhar2115](https://github.com/RahulDhankhar2115)
