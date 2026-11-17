# Food Truck POS, QR Self-Ordering & Kitchen Order Ticket System

A unified, production-ready restaurant management platform built with high performance, instant page navigation, and reliable thermal printing workflows.

---

## 🏗️ Architecture & Components

The repository is structured into three specialized components:

1. **`backend/` (API & Real-time Server)**:
   - Built with **Node.js**, **Express.js**, **TypeScript**, **Prisma ORM**, and **Socket.IO**.
   - Database: **Supabase PostgreSQL** (using connection pooler for serverless concurrency).
   - Authentication: **Supabase Auth** & JWT middleware with role-based access control (`ADMIN`, `CASHIER`, `KITCHEN_STAFF`).
   - Payment Integration: **PhonePe UPI** gateway with webhook signature verification, live checkout redirect, and sandbox simulation mode.
   - Real-time Events: Socket.IO broadcasts for instantaneous order updates, kitchen ticket calls, and print job notifications.

2. **`frontend/` (Web Application & Touchscreen POS)**:
   - Built with **React 18**, **Vite**, **TypeScript**, **Tailwind CSS**, and **TanStack React Query**.
   - **Counter POS (`/pos`)**: High-speed touch interface with 60/40 layout, search, category filters, customizable modifiers, cash change return calculator, and token confirmation dialog.
   - **Customer QR Self-Ordering (`/order/t/:qrToken`)**: Mobile-first responsive app with table recognition, sticky store schedule banner, digital menu, modifier customization drawer, cart review, mandatory Dine-In / Takeaway selection, PhonePe UPI payment, and Pay at Counter option.
   - **Mobile Orders Dashboard (`/mobile-orders`)**: Cashier management hub with live queues: *Pending Payments* (Pay at Counter), *Ready to Issue Token* (Prepaid orders), and *Confirmed/Printed*. Features a quick-refresh icon button situated between the search input and tab selector, plus token announcements for waiting customers.
   - **Kitchen Display System (`/kitchen`)**: Kanban view (*Confirmed*, *Preparing*, *Ready*) for live kitchen ticket fulfillment with sound alerts and dedicated column "clear" buttons with previous-day detection.
   - **Admin Portal (`/admin`)**: Analytics, category/menu management with image uploads and crop/zoom adjustments, modifier groups, tables with dynamic QR code generation/downloads, audit trails, and operating hours scheduling.

3. **`print-agent/` (Local Thermal Hardware Agent)**:
   - Lightweight local Node.js daemon running on the physical counter machine (PC, Mac, or Raspberry Pi) connected to hardware thermal receipt printers.
   - Maintains a Socket.IO connection with the backend to receive and print jobs:
     - **Customer Token / Receipt**: Itemized slip with token number, order type, and payment details.
     - **Kitchen Order Ticket (KOT)**: Food prep ticket with large token number, modifier choices, and customer notes.
   - Supported modes: **Network (TCP/IP 9100)**, **USB**, and **Console (Terminal simulation)**.

---

## 🛡️ Business Rules & Key Features

### 1. Atomic Sequential Token Numbers
Token sequences (e.g. `#1`, `#2` or `#T-001`) are generated atomically via PostgreSQL transactional sequences, resetting daily at the configured business reset time (e.g., 04:00 AM).

### 2. Order Confirmation & Pay at Counter vs. Online UPI
- **Pay at Counter Orders**: Customer receives an official Order Reference (`#QR-XXXX`). The order arrives in the POS *Pending Payments* queue. When the cashier confirms cash collection, an official token is generated and printed.
- **Online UPI / PhonePe Orders**: In-progress online payment sessions receive an internal session identifier (`ONLINE_PENDING-XXXX`) and do **not** pollute the cashier's *Pending Payments* list. Only upon confirmed payment does the order receive an official token and arrive in *Ready for Token* for KOT printing.
- **Session Cleanup**: If a customer navigates back from online checkout to cart or payment selection, the uncompleted session is automatically marked cancelled.

### 3. Kitchen Order Display System (KDS) & Column Clearing
- Visual Kanban columns for kitchen staff: **Confirmed Orders**, **Preparing Now**, and **Ready for Pickup**.
- Each column header features a dedicated, compact **"clear"** button squeezed directly before the count badge.
- Clicking **"clear"** opens a confirmation modal allowing the chef to clear completed or lingering previous-day orders, with smart options to clear older orders only or clear all.
- Audio alerts play automatically when new kitchen tickets arrive.

### 4. Sticky Operating Hours & Store Closed Banner
- In the customer QR mobile ordering app, store schedule alerts (e.g., "We are closed for today • Browsing menu only" or "Ordering opens today at 5:00 PM") are pinned permanently to the top of the viewport and never scroll off.
- Admins can customize operating hours, schedules, and manual emergency store closures from **Admin** → **Settings**.

### 5. Menu Items, Modifiers & Image Adjustment
- Menu items support unlimited Customization & Modifier groups (Single-select radio or Multi-select checkboxes with individual addon pricing).
- Modifiers save immediately and reflect in both customer mobile order drawers and POS counter modals.
- Photo uploads feature an interactive cropping, panning, and zoom modal (`ImageAdjustModal`) before saving.

### 6. Security & Route Protection
- Removed all hardcoded or demo credentials from the login screen.
- All administrative and staff routes (`/admin/*`, `/pos`, `/kitchen`, `/mobile-orders`) are guarded with JWT authentication, role authorization, and automatic session expiration handling.
- Express backend endpoints feature rate limiting and brute-force lockout protections.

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

### Routing & Service Bindings

- **Public Routing**:
  - `/api/(.*)` → Routes directly to the `backend` Express service.
  - `/uploads/(.*)` → Routes to the `backend` static asset handler for menu item pictures.
  - `/socket.io/(.*)` → Routes to the `backend` Socket.IO server.
  - `/(.*)` → Catch-all routes to the `frontend` Vite Single Page Application.
- **Service Binding**:
  - `backend` declares an internal binding to `frontend`. Vercel automatically injects the active frontend URL into `process.env.FRONTEND_URL` for constructing customer QR links and payment redirect URLs.
- **Entrypoint**:
  - `backend` points to `src/index.ts`, allowing Vercel to locate the source TypeScript entrypoint upon cloning.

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
npm run prisma:seed     # Seed default business, staff, menu items, and tables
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
The print agent runs on the local computer where the physical thermal printer is attached:
```bash
cd print-agent
npm install
npm run dev             # Connects to backend on localhost:5001 in console simulation mode
```
*To connect to a production Vercel deployment, update `BACKEND_URL=https://your-foodtruck.vercel.app` in `print-agent/.env`.*

---

## 🔑 Default Seed Credentials

| Role | Email | Password | Access Scope |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@foodtruck.com` | `admin123` | Full Admin Portal, POS, Kitchen, Reports & Settings |
| **Cashier** | `cashier@foodtruck.com` | `cashier123` | Counter POS & Mobile Orders Dashboard |
| **Kitchen** | `kitchen@foodtruck.com` | `kitchen123` | Kitchen Order Display Board (KDS) |

---

## 📱 QR Code Testing URLs

Once seeded, tables are created with pre-generated QR tokens:
- **Table 01**: `http://localhost:3000/order/t/qr_tbl_01_a9f2e3`
- **Table 02**: `http://localhost:3000/order/t/qr_tbl_02_b8c3d4`
- **Table 03**: `http://localhost:3000/order/t/qr_tbl_03_c7d4e5`
- **Table 04**: `http://localhost:3000/order/t/qr_tbl_04_d6e5f6`
