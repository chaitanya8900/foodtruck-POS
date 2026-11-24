# Enterprise Multi-Branch F&B Platform: SaaS Master, Super Admin Fleet, Counter POS, QR Self-Ordering & KDS

A unified, multi-tenant restaurant and food truck management platform engineered for single-truck operations and multi-branch enterprise franchises. Built with high performance, instant page navigation, strict sequential screen ordering, and reliable thermal printing workflows.

> 📖 **Comprehensive Feature Reference**: For an exhaustive breakdown of every panel, button, modal, rule, and automated workflow, refer to [`features.md`](file:///Users/chaitanyadasari/Projects/F&B%20Software/features.md).

---

## 🏗️ Architecture & Components

The repository is structured into three specialized components:

1. **`backend/` (API & Real-time Server)**:
   - Built with **Node.js**, **Express.js**, **TypeScript**, **Prisma ORM**, and **Socket.IO**.
   - Database: **Supabase PostgreSQL** (using connection pooler for serverless concurrency).
   - Multi-Tenant Hierarchy & Role-Based Access Control:
     - `SAAS_OWNER`: Global platform management, tenant provisioning, subscription lifecycle, and branch limits.
     - `SUPER_ADMIN`: Enterprise franchisee / brand owner managing multiple branches, fleet-wide analytics, and branch admins.
     - `ADMIN`: Single-branch store manager managing local menu items, pricing, staff, tables, and settings.
     - `CASHIER`: Counter POS terminal operator and mobile order queue dispatcher.
     - `KITCHEN_STAFF`: Live kitchen order preparation (KDS Kanban).
   - Payment Integration: **PhonePe UPI** gateway with webhook signature verification, live checkout redirect, and sandbox simulation mode.
   - Real-time Events: Socket.IO broadcasts for instantaneous order updates, kitchen ticket calls, and print job notifications.

2. **`frontend/` (Web Application, Portals & Touchscreen POS)**:
   - Built with **React 18**, **Vite**, **TypeScript**, **Tailwind CSS**, and **TanStack React Query**.
   - **SaaS Owner Platform (`/saas-owner`)**: Master control center for the SaaS platform owner. Monitor overall business growth, provision client businesses, configure branch limits (`max_branches`) with quota enforcement, track recurring subscriptions, and audit platform-wide payments.
   - **Super Admin Multi-Branch Fleet Portal (`/super-admin`)**: Multi-branch enterprise console. Includes fleet-wide consolidated revenue and active orders, clean Fleet Scope branch selector, branch switching with instant skeleton loaders (eliminating zero-flash states), branch activation toggles with impact confirmation safeguards, multi-branch admin user provisioning, and consolidated analytics.
   - **Counter POS (`/pos`)**: High-speed touch interface with 60/40 layout, search, category filters, customizable modifiers, "Set POS Order" screen ordering modal, cash change return calculator, and token confirmation dialog.
   - **Customer QR Self-Ordering (`/order/t/:qrToken`)**: Mobile-first responsive app with table recognition, sticky store schedule banner, digital menu with Category Ordering sequence, modifier customization drawer, cart review, mandatory Dine-In / Takeaway selection, PhonePe UPI payment, and Pay at Counter option.
   - **Mobile Orders Dashboard (`/mobile-orders`)**: Cashier management hub with live queues: *Pending Payments* (Pay at Counter), *Ready to Issue Token* (Prepaid orders), and *Confirmed/Printed*. Features a quick-refresh icon button, audio synthesizer chimes, and token announcements for waiting customers.
   - **Kitchen Display System (`/kitchen`)**: Kanban view (*Confirmed*, *Preparing*, *Ready*) for live kitchen ticket fulfillment with sound alerts, batch order status API, and dedicated column "clear" buttons with previous-day order detection.
   - **Admin Portal (`/admin`)**: Single-branch control center for categories, menu items with dual-scope screen positioning, interactive image cropping and zoom (`ImageAdjustModal`), modifier groups, tables with dynamic QR code generation/downloads, audit trails, operating hours scheduling, hardware thermal printer configuration with test-print trigger, and an advanced 9-tab Reports & Analytics engine.

3. **`print-agent/` (Local Thermal Hardware Agent)**:
   - Lightweight local Node.js daemon running on the physical counter machine (PC, Mac, or Raspberry Pi) connected to hardware thermal receipt printers.
   - Single & Dual Printer Routing: Option to route Customer Receipts to Counter Printer and Kitchen Order Tickets (KOT) to Kitchen Printer.
   - Maintains a Socket.IO connection with the backend to receive and print jobs:
     - **Customer Token / Receipt**: Itemized slip with token number, order type, and payment details.
     - **Kitchen Order Ticket (KOT)**: Food prep ticket with large token number, modifier choices, and customer notes.
   - Supported modes: **Network (TCP/IP 9100)**, **USB**, and **Console (Terminal simulation)**.

---

## 🛡️ Business Rules & Key Features

### 1. Dual-Scope Screen Positioning & Sequential Reordering Engine
- **Dual Positioning**: Items can be ordered independently for two separate contexts:
  - **Category Position (QR Menu)**: Controls the display order within its category on the mobile customer QR menu (starting at `#1` per category).
  - **POS Screen Position**: Controls the grid ordering on the cashier POS touch terminal across the entire menu.
- **Strict Gap Prevention**: Prevents non-sequential numbering (e.g., assigning position `#5` when only positions `#1` and `#2` exist). Displays clear, actionable error feedback:
  - *"Positions #X to #Y in [Scope] are not filled yet. The next available position is #X. Please fill empty positions sequentially."*
  - Retains the user's input and displays an inline red error state directly beneath the field without erasing or prematurely closing modals.
- **Cascading Conflict Resolution (`applyCascadingShift`)**:
  - When assigning a position already occupied by another item, a confirmation modal (`ConfirmPositionConflictModal`) prompts to "Force Set Position".
  - Confirming automatically shifts the conflicting item and all subsequent items down by 1 without creating any numbering gaps.
  - Automatically executes the save and closes the edit modal upon confirmation.
- **Dedicated Ordering Modals**:
  - **"Set POS Order"** modal directly inside the POS terminal.
  - **"Configure QR Menu Order"** category-wide reorder modal in Menu Items page.

### 2. Multi-Branch Fleet Management & Super Admin Controls
- Enterprise franchisors manage multiple truck branches from a single unified login (`/super-admin`).
- **Fleet Scope Sidebar**: Displays current fleet capacity (e.g., *"Fleet Scope • 3 Branches"*) cleanly without distracting switching animations.
- **Branch-Scoped Analytics & Switcher**: Super Admins can switch between individual branches or view all-branch aggregates with skeleton loaders, eliminating temporary zero-value blinks.
- **Branch Status Safeguards**: Toggling a branch status from "Active" to "Inactive" presents an explicit confirmation dialog detailing what happens:
  - Staff logins for the branch are temporarily suspended.
  - Customer QR ordering for the branch is paused.
  - Active and historical order records and reporting data are safely preserved.

### 3. SaaS Multi-Tenancy & Branch Quota Enforcement
- SaaS platform owners manage client businesses from `/saas-owner`.
- Every business is provisioned with a configurable branch quota (`max_branches`).
- **Branch Limit Validation**: SaaS Owners can adjust branch limits via a dedicated configuration dialog. The system enforces that limits cannot be reduced below the business's current active branch count, with unified error messaging across Overview and Businesses management.

### 4. Advanced Analytics & Master Excel Export
- **9-Tab Reporting Suite**:
  1. *Overall Master*: Consolidated view of all core business metrics.
  2. *Daily Sales*: Gross sales, net sales, taxes, discounts, order counts, and AOV.
  3. *Payment Breakdown*: Cash collections vs. UPI / PhonePe online gateway totals.
  4. *Top-Selling Items*: Product sales rankings by quantity and total gross revenue.
  5. *Category Contribution*: Visual share and revenue distribution across categories.
  6. *Order Channels*: Counter POS vs. Customer QR, Dine-In vs. Takeaway volume.
  7. *Hourly Rush*: Heatmap and peak-hour distribution analyzing order volume by hour.
  8. *Add-on & Upsells*: Modifier selection frequency, attachment rates, and addon revenue.
  9. *Staff Performance*: Orders processed, gross collections, and throughput per cashier.
- **Master Export**: Formatted multi-sheet Excel (`.xlsx`) workbooks and organized CSV exports.
- **Chart Polish**: Expanded Recharts YAxis margins to prevent clipping large revenue values (e.g., ₹20,000+).

### 5. Atomic Sequential Daily Token Numbers
- Token sequences (e.g. `#1`, `#2` or `#T-001`) are generated atomically via PostgreSQL transactional row locks (`SELECT ... FOR UPDATE`).
- Daily reset time is configured via a visual time selector (`HH:mm`, default `04:00 AM`).

### 6. Order Confirmation & Payment Isolation
- **Pay at Counter Orders**: Customer receives an official Order Reference (`#QR-XXXX`). The order arrives in the POS *Pending Payments* queue. When the cashier confirms payment, an official token is generated and printed.
- **Online UPI / PhonePe Orders**: In-progress online payment sessions receive an internal session identifier (`ONLINE_PENDING-XXXX`) and do **not** pollute the cashier's *Pending Payments* list. Only upon confirmed payment does the order receive an official token and arrive in *Ready for Token*.
- **Session Cleanup**: If a customer navigates back from online checkout to cart, the uncompleted session is automatically marked cancelled.

### 7. Kitchen Order Display System (KDS) & Column Clearing
- Visual Kanban columns for kitchen staff: **Confirmed Orders**, **Preparing Now**, and **Ready for Pickup**.
- Each column header features a dedicated, compact **"clear"** button squeezed directly before the count badge.
- Clicking **"clear"** opens a confirmation modal distinguishing between today's tickets and lingering previous-day orders ("Clear Older Only" vs "Clear All").
- Audio alerts play automatically when new kitchen tickets arrive.

### 8. Sticky Operating Hours & Store Closed Banner
- In the customer QR mobile ordering app, store schedule alerts (e.g., "We are closed for today • Browsing menu only") are pinned permanently to the top of the viewport.
- Admins can customize operating hours, schedules, and manual emergency store closures from **Admin** → **Settings**.

### 9. Thermal Hardware & Dual Printer Routing
- Support for Single Printer (Receipt + KOT on one printer) or Dual Printers (Receipt to Counter, KOT to Kitchen).
- Built-in "Test Print" action in Admin Settings to verify thermal hardware connectivity.
- Supported protocols: Network (TCP/IP Port 9100), USB, and Console preview.

---

## ☁️ Deployment on Vercel (Multi-Service Project)

This repository is configured to deploy as a unified **Vercel Multi-Service Project** via [`vercel.json`](file:///Users/chaitanyadasari/Projects/F&B%20Software/vercel.json). Both frontend and backend deploy within a single project under the same custom domain.

### Multi-Service Configuration Overview

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "services": {
    "backend": {
      "root": "backend",
      "framework": "express",
      "entrypoint": "src/index.ts",
      "buildCommand": "npm run build",
      "bindings": [
        {
          "type": "service",
          "service": "frontend",
          "format": "url",
          "env": "FRONTEND_URL"
        }
      ]
    },
    "frontend": {
      "root": "frontend",
      "framework": "vite",
      "buildCommand": "npm run build",
      "outputDirectory": "dist"
    }
  },
  "rewrites": [
    { "source": "/api/(.*)", "destination": { "service": "backend" } },
    { "source": "/uploads/(.*)", "destination": { "service": "backend" } },
    { "source": "/socket.io/(.*)", "destination": { "service": "backend" } },
    { "source": "/(.*)", "destination": { "service": "frontend" } }
  ]
}
```

### Required Environment Variables on Vercel

Configure these environment variables in your Vercel Project Settings (**Settings** → **Environment Variables**):

| Variable | Target Service / Scope | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | `backend` | Supabase Session Pooler connection string (`aws-0-[region].pooler.supabase.com:5432/postgres`) |
| `DIRECT_URL` | `backend` | Direct PostgreSQL connection string for Prisma migrations (port 5432) |
| `SUPABASE_URL` | `backend` | Supabase project URL (`https://[PROJECT_REF].supabase.co`) |
| `SUPABASE_ANON_KEY` | `backend` | Supabase anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | `backend` | Supabase service-role secret key (for administrative actions) |
| `JWT_SECRET` | `backend` | Secret key for signing authorization JWTs |
| `JWT_EXPIRES_IN` | `backend` | JWT expiration duration (e.g. `7d`) |
| `PHONEPE_MERCHANT_ID` | `backend` | PhonePe Merchant ID (`PGTESTPAYUAT` for sandbox) |
| `PHONEPE_SALT_KEY` | `backend` | PhonePe Salt Key |
| `PHONEPE_SALT_INDEX` | `backend` | PhonePe Salt Index (e.g. `1`) |
| `PHONEPE_ENV` | `backend` | `UAT` for sandbox testing or `PROD` for live payments |
| `VITE_SUPABASE_URL` | `frontend` | Supabase project URL for frontend client initialization |
| `VITE_SUPABASE_ANON_KEY` | `frontend` | Supabase anon/public key for frontend client initialization |

---

## 💻 Local Development Setup

### 1. Database Setup (Supabase PostgreSQL)
Ensure your Supabase project credentials are set in `backend/.env`. Then run:
```bash
cd backend
npx prisma db push      # Push schema to database
npx prisma generate     # Generate Prisma Client
npm run prisma:seed     # Seed default businesses, staff, menu items, and tables
```

### 2. Start the Backend API Server
```bash
cd backend
npm install
npm run dev             # Starts Express server on http://localhost:5001
```

### 3. Start the Frontend Web App
```bash
cd frontend
npm install
npm run dev             # Starts Vite development server on http://localhost:3000
```

### 4. Run the Print Agent (Local Terminal or Thermal Printer)
```bash
cd print-agent
npm install
npm run dev             # Connects to backend on localhost:5001 in console simulation mode
```

---

## 🔑 Default Seed Credentials

| Role | Email | Password | Access Scope |
| :--- | :--- | :--- | :--- |
| **SaaS Owner** | `saasowner@posplatform.com` | `admin123` | Master SaaS Control, Business Provisioning, Branch Limits & Subscriptions |
| **Super Admin** | `superadmin@foodtruck.com` | `admin123` | Fleet Management, Multi-Branch Analytics, Branch Admins & Status Controls |
| **Admin** | `admin@foodtruck.com` | `admin123` | Single-Branch Admin Portal, Menu Ordering, Tables, Settings & Reports |
| **Cashier** | `cashier@foodtruck.com` | `cashier123` | Counter POS, Screen Ordering ("Set POS Order"), Mobile Orders Dashboard |
| **Kitchen** | `kitchen@foodtruck.com` | `kitchen123` | Kitchen Order Display Board (KDS) & Column Clearing |

---

## 📱 QR Code Testing URLs

Tables are created with pre-generated QR tokens:
- **Table 01**: `http://localhost:3000/order/t/qr_tbl_01_a9f2e3`
- **Table 02**: `http://localhost:3000/order/t/qr_tbl_02_b8c3d4`
- **Table 03**: `http://localhost:3000/order/t/qr_tbl_03_c7d4e5`
- **Table 04**: `http://localhost:3000/order/t/qr_tbl_04_d6e5f6`
