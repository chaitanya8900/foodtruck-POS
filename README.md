# Food Truck POS and QR Ordering

A multi-branch restaurant platform for counter sales, customer self-ordering, kitchen tickets, and thermal printing. Each branch has its own menu, unified ordering QR, and table QRs. A company owner can manage several branches, while the SaaS owner manages client businesses and subscriptions.

## Application map

| User | Where to start | Main tasks |
| --- | --- | --- |
| SaaS owner | `/saas-owner` | Provision businesses, set branch quotas, manage subscriptions and record subscription payments |
| Company owner (super admin) | `/super-admin` | Manage branches and admins, set service availability and compare branch performance |
| Branch admin | `/admin` | Manage menu items, QR codes, staff, hours, order history, reporting and printer settings |
| Cashier | `/pos` and `/mobile-orders` | Take counter orders, collect payment, handle QR orders and print slips |
| Kitchen staff | `/kitchen` | Move tickets through preparation and pickup |
| Customer | `/order/t/:qrToken` | Scan a branch or table QR, browse the menu, order and track progress |

See the [feature guide](features.md) for individual controls and the [security guide](SECURITY.md) for deployment settings.

## Run locally

Use Node.js 22.12 or newer in the Node 22 line, npm, and PostgreSQL. Each of the three applications has its own lockfile. Run each command block from the repository root in a separate terminal.

**1. Start the API.** In `backend/`, copy `.env.example` to `.env` if this is a new checkout. Set `DATABASE_URL` and `DIRECT_URL` to your development database and set `PORT=5001`. For a **new, empty development database**, run the following:

```sh
cd backend
npm ci
npx prisma db push
npx prisma db execute --schema prisma/schema.prisma --file prisma/print-delivery.sql
npm run prisma:seed
npm run dev
```

For an existing database, review schema changes before applying them and skip the demo seed. The seed updates demo accounts. If an older installation reports a missing `businesses.unified_qr_token` during sign-in, check its schema against the [branch QR upgrade SQL](backend/prisma/branch-qr-tokens.sql). That script adds the column and updates legacy unified-QR order references. Apply it once on an installation missing that column.

**2. Start the web app.** Vite serves the UI at `http://localhost:3000` and proxies API, upload and socket requests to port 5001.

```sh
cd frontend
npm ci
npm run dev
```

Open `/login`. The development seed creates `admin@foodtruck.com`, `cashier@foodtruck.com`, and `kitchen@foodtruck.com` with the demo passwords in the [seed file](backend/prisma/seed.ts). The development login page also has quick-fill buttons. The SaaS owner and super admin buttons require accounts already present in the database.

**3. Start the print agent** to preview or print receipts and kitchen order tickets. Copy the [agent environment example](print-agent/.env.example) to `print-agent/.env` for a new installation. Set `BACKEND_URL=http://localhost:5001`, the branch's `BUSINESS_ID`, and an `AGENT_TOKEN` that matches the backend configuration. Choose Simulator in Printer Settings for a hardware-free preview. Existing databases also need the additive print-delivery SQL before running the updated backend. See the [printer installation and verification guide](print-agent/README.md).

```sh
cd print-agent
npm ci
npm run dev
```

## Try a branch order

1. Sign in as a branch admin and open **Tables & QRs**. Open the unified QR link for the branch or create a table and open its QR. For phone testing, the phone must be able to reach the web app at the address encoded in the QR.
2. Choose an available item and service type, then select **Pay at Counter**. The customer sees an order reference.
3. Open **Mobile Orders** as the cashier and confirm payment. The order receives its daily token. Follow the ticket in **Kitchen** and check the receipt and kitchen ticket through the print agent.

To change the customer menu sequence, use **Configure QR Order** on **Menu Items** or **Tables & QRs**. The featured list and each category have their own order. Use **Set POS Order** at the counter for the POS grid.

## Build and deploy

Run `npm run build` separately in `backend/`, `frontend/`, and `print-agent/`. The [Vercel configuration](vercel.json) routes `/api`, `/uploads`, and `/socket.io` to Express and serves the web app from `frontend/dist`. The hardware agent runs on the machine with printer access. On Vercel the agent polls the API over HTTPS. Persistent Node deployments can also use Socket.IO.

Set production values from the [backend environment example](backend/.env.example) and [deployment configuration](SECURITY.md#deployment-configuration). These include the database connections, a unique JWT signing secret, trusted browser origins, and branch-specific printer credentials. For online UPI, configure each participating branch's verified receiving address and the merchant callback credentials. Checkout displays the branch payment QR and waits for confirmation. Pay at Counter is available when a branch has no configured receiving address. Verify settlement with your merchant before rollout.
