# Security guide

This guide describes the access controls implemented by the application, the settings operators must supply, and how to report a concern.

## Sessions and staff access

- Local sign-in verifies bcrypt password hashes. When configured, Supabase can also authenticate eligible accounts with a confirmed email matching the staff account. Each provider sign-in uses a separate client from staff provisioning. Unknown accounts and incorrect passwords receive the same invalid-credentials message.
- New and reset passwords require 15 characters and are checked against a local common-password dictionary. The API enforces bcrypt’s 72-byte input limit on new passwords. Existing password hashes remain usable.
- The browser receives its signed session in an HttpOnly, SameSite=Lax cookie marked Secure on deployment. Cookie-authenticated writes require a custom request header under the trusted-origin CORS policy. Explicit bearer clients authenticate against the same server session records. HTTP access checks the session, account version, role and branch status. Sockets check the session on connection and at least once per minute. Successful logout revokes the session in the database. Offline sign-out clears the terminal locally; server-side expiry still applies.
- Staff sessions expire after 30 minutes without activity and at their absolute JWT expiry (seven days by default). Browser keyboard and pointer interactions refresh activity; background board polling does not. The public customer pickup display uses its separate public route.

- Branch admins manage staff and printer settings. Cashiers can operate the counter, work mobile orders, collect payments and use the branch print queue. Kitchen staff can advance kitchen tickets. Supervisors have cashier and kitchen permissions within their branch. Kitchen staff, supervisors and branch admins can advance kitchen tickets. Super admin branch selection is checked against the owner’s organization.
- The backend restricts reports, printer configuration and the QR directory to management roles. The cashier uses the operational table list, order-service settings and print queue. Report queries restrict company accounts to their assigned branches, including when the list is empty.
- POS drafts in browser storage are keyed by branch and user. An authorized checkout still validates the branch, table, enabled service type, items and prices on the server.

Only the SaaS owner sets per-branch staff allowances. The staff-limit database trigger serializes active profile creation, reassignment and reactivation against the destination branch. Company branch creation and provider quota changes acquire a shared headquarters row lock before counting branches and updating the allowance or allocating a branch.

## Public ordering, settlement and printing

- Public QR links resolve an opaque token to its branch or table. In Postpaid mode the unified QR is browse-only. The first table QR ticket sets the phone number for later QR orders during that sitting. Matching the entered number is a table-order continuity check. It does not verify ownership of the phone.
- Public ordering-status notifications tell clients to refresh. Branch identifiers, subscription status and opening details stay out of the global event payload. Business settings audit entries use the fields accepted by the update handler.
- Public menu requests check branch and parent suspension before returning a cached menu. Customer cancellation and pay-at-counter switching return the customer tracking view, which omits contact details, internal payment records and printer job payloads.
- Only a branch admin can change QR KOT auto-printing. The API takes the branch ID from the authenticated session and stores separate prepaid and postpaid preferences. The general settings API rejects writes to either preference. Cashiers can release waiting tickets through Mobile Orders.
- For automatic QR printing, the original KOT is queued in the same database transaction as the successful prepaid online payment or the new postpaid table ticket. A postpaid ticket remains unpaid until staff settle the table. Staff can remove an open ticket only before its KOT is queued.
- Printing an unpaid table bill checks the reviewed ticket IDs against the branch’s open table and queues a receipt snapshot. Retrying the same print request uses its request ID. The table stays open. Settlement checks the reviewed tickets under database locks, records the selected payment method and links the tickets to one numbered sale. Repeating the same settlement returns the existing bill.
- A receiving-address QR lets the customer initiate UPI payment. The webhook verifies the signed callback with a timing-safe checksum comparison, looks up the merchant transaction and handles repeat notifications for a paid transaction.
- Print agents authenticate for an assigned branch. A job can be pending, simulated, submitted, failed, or have an uncertain delivery outcome. Operators should check the queue and printer before requesting another copy when delivery is uncertain.

## API, uploads and diagnostics

- Express uses Helmet and checks browser origins. IP-based limits include 15 unsuccessful login requests per 15 minutes, 100 public order requests per five minutes, and a general limit of 1,500 requests per 15 minutes. Failed sign-in attempts also have an in-process lockout keyed by IP and normalized email.
- Order services calculate prices from the branch menu and store item and price snapshots. Database access uses Prisma and parameterized queries. Checkout validates required modifiers and selection limits against the current menu. Cash collected against a prepaid QR order must cover its total. Any change given stays out of recorded revenue. Historical bills use the saved amounts.
- Image uploads accept JPEG, PNG and WebP, inspect file signatures, enforce a 5 MB limit and generate server-side filenames. The backend uploads validated files to the public Supabase Storage bucket `menu-photos` using its server credential. Customer menus use public read URLs. Keep write permissions restricted to the backend. Legacy disk uploads and database-backed photos use the same public filename allowlist. Responses use the detected image type and disable content-type sniffing.
- Unexpected errors use a generic production response. Structured logs redact configured credential fields, including password fields, authorization headers and cookies. Payment initiation logs use an internal payment ID. The production print simulator logs a rendering acknowledgement, while the development simulator prints the document preview, which can contain customer details.

## Deployment configuration

- Run the API with `NODE_ENV=production`. Supply a unique `JWT_SECRET` of at least 32 random characters. Production rejects the sample key and built-in demo passwords. Set staff passwords before rollout. Replacing an existing signing key requires users to sign in again.
- For a dedicated Supabase database, disable the Data API if unused. If it is enabled, apply [the browser-role permissions script](backend/prisma/supabase-browser-access.sql) after schema setup and after adding application tables. Include each new table in the script. The integration suite checks the effective table privileges of both browser roles in an isolated database. The script revokes direct browser-role grants on the restaurant tables. The API connects through its own PostgreSQL role, which must retain its privileges. Review custom database policies, views, functions and role memberships separately.
- Set `FRONTEND_URL` and list any additional exact browser origins in `CORS_ORIGIN`, including separately hosted branch domains or previews.
- Set `PRINT_AGENT_TOKENS` to a JSON object mapping each branch UUID to a distinct random token of at least 32 characters. Use the matching `BUSINESS_ID` and `AGENT_TOKEN` on each local agent. Set `NODE_ENV=production` on the agent and use HTTPS for a remote backend. For one branch the backend also accepts `PRINT_AGENT_BUSINESS_ID` with `AGENT_TOKEN`.
- Set `PHONEPE_BRANCH_PAYEES` to a JSON object mapping each UPI-enabled branch UUID to its verified receiving address. Configure the merchant ID, salt key and salt index for the existing PhonePe callback integration. A displayed UPI QR alone does not confirm settlement. A branch without a configured payee offers the counter-payment fallback.
- The development payment simulator is available to local clients. Set `PHONEPE_LAN_SANDBOX=true` only for LAN sandbox testing, using a test database. Production disables the simulator.

## 🔒 Reporting a Vulnerability

If you discover a potential security vulnerability within this repository, please send an email to `security@foodtruck.com` with reproducible steps.
