# Restaurant POS and QR Ordering

A point-of-sale platform for restaurants, cafés, and other food businesses. It supports counter sales, customer self-ordering, kitchen tickets, and thermal printing. Each branch has its own menu, one unified menu QR, and individual table QRs. A company owner can manage several branches, while the SaaS owner manages client businesses and subscriptions.

## Application map

| User | Where to start | Main tasks |
| --- | --- | --- |
| SaaS owner | `/saas-owner` | Provision businesses, set branch, staff and table limits, manage subscriptions and record subscription payments |
| Company owner (super admin) | `/super-admin` | Manage branches and admins, set service availability and compare branch performance |
| Branch admin | `/admin` | Manage menu items, QR codes, staff, hours, order history, reporting and printer settings |
| Supervisor | Cashier pages plus `/kitchen` | Handle branch orders and payments, print slips and advance kitchen tickets |
| Cashier | `/pos`, `/mobile-orders`, and `/table-management` at postpaid branches | Take counter orders, collect payment, handle QR orders and print slips |
| Kitchen staff | `/kitchen` | Move tickets through preparation and pickup |
| Customer | `/order/t/:qrToken` | Scan a branch or table QR, browse the menu, order and track progress |

See the [feature guide](features.md) for individual controls and the [security guide](SECURITY.md) for deployment settings.

## Customer QR menu design

Customize the prepaid and postpaid customer menus, including per-branch colors, layouts, and optional navbar logos, using the [QR design guide](frontend/src/qr-design/README.md).

## Run locally

Use Node.js 22.12 or newer in the Node 22 line, npm, and PostgreSQL. Each of the three applications has its own lockfile. Run each command block from the repository root in a separate terminal.

**1. Start the API.** In `backend/`, copy `.env.example` to `.env` if this is a new checkout. Set `DATABASE_URL` and `DIRECT_URL` to your development database and set `PORT=5001`. For a **new, empty development database**, run the following:

```sh
cd backend
npm ci
npx prisma db push
npx prisma db execute --schema prisma/schema.prisma --file prisma/table-categories.sql
npx prisma db execute --schema prisma/schema.prisma --file prisma/table-limit.sql
npx prisma db execute --schema prisma/schema.prisma --file prisma/payment-tenders.sql
npx prisma db execute --schema prisma/schema.prisma --file prisma/menu-photos.sql
npx prisma db execute --schema prisma/schema.prisma --file prisma/print-delivery.sql
npx prisma db execute --schema prisma/schema.prisma --file prisma/staff-limit.sql
npx prisma db execute --schema prisma/schema.prisma --file prisma/supabase-browser-access.sql
npm run prisma:seed
npm run dev
```

For existing demo installations, run `npx prisma db execute --schema prisma/schema.prisma --file prisma/restaurant-branding.sql` from `backend/` to update the original demo branch name, receipt heading, and admin display name.

For existing databases, apply `prisma/menu-stock.sql` from `backend/` with the Prisma db execute command above and regenerate the client before deploying timed stock availability. Existing unavailable items stay unavailable until edited.

For existing databases, apply `npx prisma db execute --schema prisma/schema.prisma --file prisma/mobile-confirmed-clear.sql` from `backend/` before deploying the prepaid Confirmed list update.

For branch table limits, run `npx prisma db execute --schema prisma/schema.prisma --file prisma/table-limit.sql` from `backend/` and regenerate the Prisma client before deploying. Existing branches start with unlimited tables.

To enable per-branch active staff limits, run `npx prisma db execute --schema prisma/schema.prisma --file prisma/staff-limit.sql` from `backend/` before deploying the updated application. Branches start with unlimited staff.

To enable Supervisor accounts on an existing database, run `npx prisma db execute --schema prisma/schema.prisma --file prisma/supervisor-role.sql` from `backend/` and regenerate the Prisma client.

Before deploying the postpaid QR feature to an existing database, run `npx prisma db execute --schema prisma/schema.prisma --file prisma/postpaid.sql` from `backend/` and regenerate the Prisma client. The migration defaults existing branches and orders to Prepaid. For table billing, also run `npx prisma db execute --schema prisma/schema.prisma --file prisma/table-billing.sql` before starting the updated backend.

For postpaid table categories and category prices on an existing database, apply `prisma/table-categories.sql` with the same Prisma command and regenerate the client. Existing table QRs keep working and their tables start in General.

Menu photos live in the public `menu-photos` bucket in Supabase Storage, under the uploading branch ID. Menu items store the public URL. Configure `SUPABASE_URL` and the server-only `SUPABASE_SERVICE_ROLE_KEY`, then run these commands from `backend/` to create the bucket and migrate existing photos. If photos were stored on disk, point the import at their upload directory. The import verifies each public object against its source before clearing its legacy database bytes. Migrated filenames resolve through the legacy image handler. A disk-only image still needs its original file. The repository excludes backend/uploads/ from version control. On older installations, back up that directory and migrate or restore it before replacing the deployment.

```sh
npx prisma db execute --schema prisma/schema.prisma --file prisma/menu-photos.sql
npx prisma generate
npx tsx prisma/import-menu-photos.ts ./uploads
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

## Manage branch staff limits

In **SaaS Owner → Businesses & Branch Limits**, expand a business using the arrow beside its branch count. Select the pencil for headquarters or a branch to see active staff and edit its limit. A blank limit allows unlimited staff. Each active branch admin, supervisor, cashier and kitchen account uses one place. Disabling an account frees its place. Each staff email belongs to one account across the platform.

## Try a prepaid order

1. At a prepaid branch, sign in as a branch admin and open **Tables & QRs**. Open the unified QR link for the branch or create a table and open its QR. For phone testing, the phone must be able to reach the web app at the address encoded in the QR.
2. Choose an available item and service type, then select **Pay at Counter**. The customer sees an order reference.
3. Open **Mobile Orders** as the cashier and confirm payment. The order receives its daily token. Follow the ticket in **Kitchen** and check the receipt and kitchen ticket through the print agent.

To test the prepaid online flow, open an online UPI checkout on the development server. After the amount loads, choose **Simulate Failure**, **Retry UPI Payment**, then **Approve & Simulate UPI Payment**. A retry creates a fresh payment reference for the same order. Approval records a test payment and issues the token. For phones on the same private network, set `PHONEPE_ENV=UAT` and `PHONEPE_LAN_SANDBOX=true` in the backend test environment and restart the backend. Use a test branch and database. Production checkout keeps the simulator disabled.

## Try a postpaid table

1. In **Super Admin → Manage Branches**, choose **Postpaid** for the branch. In **Tables & QRs**, create a table. Its QR accepts orders. The branch’s unified QR is for browsing.
2. Place a customer order through the table QR. By default, staff open the highlighted table in **Mobile Orders** and press **Print KOT**. A branch admin can enable **Auto-print KOT's** on that page to send each new QR ticket to the kitchen as soon as the customer places the order.
3. Add another item from **Counter POS**. Select the same table and a service type, then press **Confirm & Print**. This queues the counter ticket’s KOT automatically. Both **Table Management** and **Mobile Orders** show the two tickets and their combined total.
4. Open the table and choose **Print Bill** to reach **Collect payment**. Choose **Print Bill** again to give the customer an itemized unpaid bill and leave the table open. Once paid, select Cash, UPI, Card or Multi-pay and choose **Record payment**. To collect and print the paid receipt in one step, choose **Record payment & print bill**.
5. Check **Order History** for the single numbered sale. Both table views are ready for the next guests.

For automatic kitchen tickets from QR orders, the branch admin confirms **Auto-print KOT's** in **Mobile Orders**. At prepaid branches, the switch is under **Ready for Token** and takes effect when online payment succeeds. At postpaid branches, it is on the table board and takes effect when a customer submits a table order. Each mode defaults to manual printing. The server queues automatic tickets even when staff have closed the page.

## Verification

After adding application tables, update and reapply the browser-role permissions script after schema changes. The HTTP and socket integration suite exercises these permissions in an isolated database. See the [security guide](SECURITY.md) and [project status](status.md).

From the repository root, run `npm --prefix backend run test:printing` to exercise the API and print agent against a disposable PostgreSQL database. The suite covers branch isolation, prepaid orders, mixed QR and POS table tickets, unpaid bills, settlement retries and print delivery. From `frontend/`, run `node --test test/*.test.mjs` for checkout and print controls. Simulator and loopback tests cover software behavior. Verify paper output and cutting on the target printer before rollout.

## Build and deploy

Run `npm run build` separately in `backend/`, `frontend/`, and `print-agent/`. The [Vercel configuration](vercel.json) routes `/api`, `/uploads`, and `/socket.io` to Express and serves the web app from `frontend/dist`. The hardware agent runs on the machine with printer access. On Vercel the agent polls the API over HTTPS. Persistent Node deployments can also use Socket.IO.

Set production values from the [backend environment example](backend/.env.example) and [deployment configuration](SECURITY.md#deployment-configuration). These include the database connections, a unique JWT signing secret, trusted browser origins, and branch-specific printer credentials. For online UPI, configure each participating branch's verified receiving address and the merchant callback credentials. Checkout displays the branch payment QR and waits for confirmation. Pay at Counter is available when a branch has no configured receiving address. Verify settlement with your merchant before rollout.
