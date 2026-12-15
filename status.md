# Project status

Updated 8 December 2026. This page records the current application behavior and the checks performed on this revision. Setup instructions are in the [README](README.md), operator workflows in the [feature guide](features.md), and deployment controls in the [security guide](SECURITY.md).

## Current functionality

| Area | Implemented behavior |
| --- | --- |
| Prepaid ordering | Counter POS supports cash, UPI, card and split tender. Customers ordering by QR can pay online or at the counter. Branch admins choose which customer details to request for online orders and whether eligible QR orders print a KOT automatically. |
| Postpaid table service | Counter and table QR tickets share one open table across Table Management and Mobile Orders. Staff can print a bill before collection, record payment separately, or collect and print together. Table categories control QR menu visibility and category prices. |
| Operations | Cashiers use POS and Mobile Orders, plus Table Management in postpaid mode. Kitchen staff use the KOT display. Supervisors have both sets of operational permissions. Provider controls include company branch limits and per-branch staff and table limits. |
| Reporting | The branch dashboard shows daily cash, UPI and card collections and order sources, a seven-day sales trend, and monthly top sellers. Reports support date ranges and exports. |
| Media and printing | New menu photos use Supabase Storage. Legacy image URLs have a compatibility handler. The print agent supports receipt and KOT routing, retry handling and simulated delivery. |

## Verification on 8 December 2026

- Built the backend, frontend and print agent. HTTP and socket integration tests passed, including checkout, permissions and print recovery. Frontend tests and print-agent rendering and transport tests passed.
- Checked effective privileges on all 19 application tables in the configured Supabase database after applying the permissions script. Both browser roles had zero direct table privileges. The backend retained read access.
- Compared the 28 local legacy uploads with the configured catalog and storage metadata. Two matched current Storage objects byte-for-byte. The other 26 had no catalog reference in this database. A verified backup preserves all 28 for installations with older references.
- npm audit reported zero known vulnerabilities for the three application lockfiles at review time. Physical printer delivery, live payment settlement and other deployments require environment-specific verification.

## Future scope recorded in the PRD

The existing backlog includes customer SMS or WhatsApp notifications, raw ingredient inventory, loyalty rewards, third-party delivery order ingestion and sales forecasting. These remain planning items. See the [PRD](PRD.txt).

## Historical revision notes

The entries below describe earlier revisions and may refer to workflows superseded by the current feature guide.


| Date | Author / Agent | Changes & Milestones Achieved |
| :--- | :--- | :--- |
| **2026-11-24 (Update 14)** | Antigravity AI | **Screen Positioning Engine, Cascading Reordering & Modal Lifecycle Hardening**: <br>1. **Sequential Gap Enforcement**: Implemented `validateSequentialOrder` in [`orderUtils.ts`](frontend/src/utils/orderUtils.ts) preventing arbitrary number gaps. Formatted actionable error messages explaining unfilled positions and next available slots. <br>2. **Non-Destructive Field Validation**: Retained typed invalid positions in input fields with inline red error alerts, stopping premature form submissions without wiping values or closing modals. <br>3. **Cascading Reorder Conflict Handling**: Built `ConfirmPositionConflictModal` and `applyCascadingShift` allowing users to force-set positions while shifting conflicting items forward without gaps. <br>4. **Automatic Modal Closing**: Fixed conflict confirmation flow so that saving an item with a confirmed shift automatically executes save and closes the modal with a success toast. Synchronized across [`MenuItemsPage.tsx`](frontend/src/pages/admin/MenuItemsPage.tsx) and [`POSPage.tsx`](frontend/src/pages/pos/POSPage.tsx). |
| **2026-11-24 (Update 13)** | Antigravity AI | **Super Admin Multi-Branch Management Portal & Zero-State Skeleton Loaders**: <br>1. **Super Admin Console (`/super-admin`)**: Added dedicated layout and portal for enterprise franchise owners with branch overview, branch management, admin assignment, and consolidated reporting ([`SuperAdminLayout.tsx`](frontend/src/components/layout/SuperAdminLayout.tsx), [`superAdmin.routes.ts`](backend/src/routes/superAdmin.routes.ts)). <br>2. **Skeleton Loaders for Branch Switching**: Replaced 1-second zero-value flash with clean skeleton loaders across reports and metric cards when switching branches ([`SuperAdminReportsPage.tsx`](frontend/src/pages/super-admin/SuperAdminReportsPage.tsx)). <br>3. **Branch Deactivation Safeguards**: Added explicit confirmation modal on deactivating a branch detailing consequence on staff logins, QR ordering pause, and data preservation ([`SuperAdminBranchesPage.tsx`](frontend/src/pages/super-admin/SuperAdminBranchesPage.tsx)). <br>4. **Clean Branch Overview Navigation**: Stabilized sidebar to show *"Branch Overview • 3 Branches"* cleanly without distracting animations. |
| **2026-11-23 (Update 12)** | Antigravity AI | **SaaS Multi-Tenant Platform & Subscription Governance**: <br>1. **SaaS Owner Portal (`/saas-owner`)**: Created master platform layout, dashboard, businesses management, subscriptions, and payment tracking for global platform owners ([`SaaSLayout.tsx`](frontend/src/components/layout/SaaSLayout.tsx), [`saasOwner.routes.ts`](backend/src/routes/saasOwner.routes.ts)). <br>2. **Branch Limit Quota Enforcement**: Provisioned `max_branches` on businesses with validation preventing reducing limits below currently active branches. Fixed modal top padding issues across overview and business views. |
| **2026-11-20 (Update 11.5)** | Antigravity AI | **Advanced Analytics Suite, Master Excel Export, Dual Thermal Printer Routing & Time Selector**: <br>1. **Advanced Reports**: Added Hourly Rush heatmap, Category Contribution share charts, Add-on/Upsell attachment tracking, and Staff Performance metrics to [`ReportsPage.tsx`](frontend/src/pages/admin/ReportsPage.tsx). <br>2. **Master Excel Export**: Generated multi-sheet formatted `.xlsx` workbooks for comprehensive offline accounting. <br>3. **Dual Printer Routing & Test Print**: Added Single vs. Dual thermal printer routing options (Receipt to Counter, KOT to Kitchen) and in-app test-print verification in [`SettingsPage.tsx`](frontend/src/pages/admin/SettingsPage.tsx). <br>4. **Token Reset Time Picker**: Upgraded daily sequence reset setting to a precision visual time selector (`HH:mm`). |
| **2026-11-17 (Update 11)** | Antigravity AI | **Kitchen Display System Column "Clear" Controls, Batch Order Status API & Documentation Sync**: Added compact column clear buttons with smart previous-day order detection, atomic batch status endpoint `PATCH /api/orders/batch-status`, and verified 0 TypeScript compilation errors. |
| **2026-11-10 (Update 10)** | Antigravity AI | **Mobile Orders Quick Refresh, Customizations/Modifiers Persistence & Pending Payments Isolation Fix**: Fixed online payment isolation, added quick refresh button, and persisted modifier groups in PostgreSQL. |
| **2026-11-10 (Update 9)** | Antigravity AI | **Sticky Operating Hours Alert Banner & Application Security Hardening**: Sticky schedule banners, demo credential removal, and route guarding. |
| **2026-11-04 (Update 8)** | Antigravity AI | **Comprehensive System Audit, Data Contract Normalization & API Hardening**: System audit and print agent stability. |
| **2026-11-04 (Update 7)** | Antigravity AI | **Security Hardening, Asset Protection, UI/UX Polish & Flow Optimization**: Binary magic byte verification on uploads and image adjust modal. |
| **2026-11-03 (Update 6)** | Antigravity AI | **Mobile Device QR Ordering & Insecure Context Polyfill**: Added `crypto.randomUUID` polyfill for mobile WebKit. |
| **2026-11-03 (Update 5)** | Antigravity AI | **Luxury Deep Maroon Theme Overhaul & High-Contrast Typography**. |
| **2026-11-02 (Update 4)** | Antigravity AI | **Complete UI/UX Theme Overhaul & Core Flow Fixes**. |
| **2026-11-02 (Update 3)** | Antigravity AI | Migrated primary database from local Docker to **Neon Serverless Postgres 16**. |
| **2026-11-02 (Update 2)** | Antigravity AI | Removed all dummy/mock data and bypass tokens. Reset database to clean production state. |
| **2026-11-02** | Antigravity AI | Initial creation of `status.md`. Documented 100% MVP completion against PRD. |
