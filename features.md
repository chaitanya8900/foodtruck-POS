# Comprehensive Feature Catalog & Capabilities Specification

**Document**: Platform Feature Reference Guide  
**System**: Enterprise Multi-Branch F&B Platform (SaaS Master, Super Admin Fleet, Counter POS, QR Self-Ordering & KDS)  
**Last Updated**: November 2026  

---

## 1. Executive System Overview & Role-Based Architecture

The software is an enterprise-grade restaurant and food truck management platform designed to scale from single-location food trucks to nationwide multi-branch franchises and multi-tenant SaaS networks.

### Multi-Tier Role Hierarchy & Access Boundaries

| Role | Operational Scope | Access Boundary & Guardrails |
| :--- | :--- | :--- |
| **`SAAS_OWNER`** | Global SaaS Platform Master | Has unrestricted visibility across all client businesses, branch quotas, subscription billings, and global payment logs. Hidden from restaurant staff and single-branch views. |
| **`SUPER_ADMIN`** | Enterprise Franchisee / Brand Owner | Manages all branches under their brand/company, views fleet-wide consolidated revenue, switches between branch-scoped analytics, controls branch activation status, and provisions branch managers (`ADMIN`). |
| **`ADMIN`** | Single-Branch Store Manager | Scoped strictly to their designated branch. Manages branch menu items, screen positioning, categories, staff, tables, local operating hours, thermal printers, and branch-specific financial reports. |
| **`CASHIER`** | Front-of-House POS Operator | Accesses the touchscreen Counter POS (`/pos`) and Mobile Orders Dispatcher (`/mobile-orders`). Places orders, collects cash/UPI payments, settles change, issues tokens, and prints tickets. |
| **`KITCHEN_STAFF`** | Back-of-House Kitchen Chef | Accesses the Kitchen Display System (`/kitchen`). Views live KOT Kanban tickets, updates preparation stages, and clears completed or previous-day tickets. |
| **`CUSTOMER`** | Public Diner (Mobile Web) | Zero-install self-ordering experience accessed by scanning a table QR code. Browses menu, customizes modifiers, selects order type (Dine-In/Takeaway), and pays via PhonePe UPI or at counter. |

---

## 2. SaaS Owner Platform (`/saas-owner`)

The SaaS Owner Platform is the highest governance tier in the software, providing complete oversight of client restaurant businesses, subscriptions, and branch quota allocations.

### 2.1 SaaS Overview Dashboard (`/saas-owner`)
- **Real-Time Revenue Telemetry**: Displays Monthly Recurring Revenue (MRR), Annual Run Rate (ARR), and Average Revenue Per Account (ARPA).
- **Fleet Scale Metrics**: Total active client businesses, total active physical branches operating across the platform, and live customer order throughput.
- **Platform Health & Subscriptions Summary**: Breakdown of active, trialing, past-due, and cancelled subscriptions.
- **Quick Action Bar**: Direct triggers for onboarding a new client business or adjusting branch allocation quotas.

### 2.2 Businesses & Branch Quota Management (`/saas-owner/businesses`)
- **Business Directory**: Searchable list of all registered restaurant brands with status badges (`Active` / `Suspended`), owner contact information, assigned subscription tier, and active branch counts.
- **"Add Business" Modal**: Provisions a new restaurant brand with:
  - Business name, company registration, and contact details.
  - Owner login credentials (automatically provisioned with `SUPER_ADMIN` role).
  - Maximum branch limit quota (`max_branches`).
  - Timezone, primary currency, and tax regime defaults.
- **"Configure Branch Limit" Button & Modal**:
  - Sets the maximum physical branches a business can create (`max_branches`).
  - **Branch Reduction Safeguard**: The system strictly blocks reducing the limit below the business's current active branch count.
  - Unified error feedback across Overview and Businesses pages explaining why a limit reduction was rejected.
- **"Active / Inactive" Status Toggle**:
  - Instantly activates or suspends an entire client business.
  - Suspending a business locks all associated branches, prevents staff logins across all terminals, and pauses customer QR ordering platform-wide for that tenant.

### 2.3 Subscriptions Management (`/saas-owner/subscriptions`)
- **Tier Configuration**: Manages subscription tiers (`Trial`, `Starter`, `Pro`, `Enterprise`) with defined feature sets and branch allotments.
- **Billing Cycle Controls**: Monthly and annual billing schedules, renewal tracking, and automated grace period monitoring.
- **Plan Upgrade / Downgrade Controls**: Adjusts client plans, automatically syncing permitted branch limits and feature flags.

### 2.4 Payments & Financial Audit (`/saas-owner/payments`)
- **Platform Billing History**: Comprehensive ledger of subscription fees collected from client businesses.
- **Transaction Details**: Payment gateway references, invoice IDs, payment status (`Succeeded`, `Pending`, `Failed`), and payment method.

---

## 3. Super Admin Multi-Branch Management Portal (`/super-admin`)

The Super Admin portal is built for enterprise franchise owners and restaurant brand executives who oversee multiple branches from a single unified account.

### 3.1 Super Admin Layout & Global Controls (`SuperAdminLayout.tsx`)
- **Clean Fleet Scope Navigation**: Left navigation bar prominently displays total fleet capacity (e.g., *"Fleet Scope • 3 Branches"*) without distracting switching animations.
- **Global Branch Switcher Dropdown**:
  - Positioned in the header, allowing the executive to switch between **"All Branches (Fleet Aggregate)"** and specific individual branches.
  - Selecting a branch instantly updates dashboard statistics, analytics, and operational views across the entire portal.
- **Zero-Blink Skeleton Loaders**: When switching between branches, data displays use smooth skeleton loaders rather than flashing zero values, ensuring a professional executive experience.

### 3.2 Super Admin Fleet Dashboard (`/super-admin`)
- **Fleet-Wide Key Performance Indicators (KPIs)**:
  - *Consolidated Gross Revenue*: Sum of all sales across all active branches for today or selected dates.
  - *Active Orders*: Real-time count of orders currently in preparation or being served across the fleet.
  - *Average Order Value (AOV)*: Fleet-wide average ticket spend.
  - *Fleet Active Tables*: Real-time dine-in occupancy across all branches.
- **Branch Comparison Cards**:
  - Individual status cards for each branch displaying today's revenue, order volume, top-selling product, active cashier, and current branch status (`Active` / `Inactive`).
- **Quick Links**: Instant shortcuts to Branch Management, Admin Staffing, and Consolidated Reports.

### 3.3 Manage Branches (`/super-admin/branches`)
- **Branch Directory**: Grid and list views of all branches under the enterprise with address, contact phone, manager name, and active status.
- **Branch Quota Progress Indicator**: Displays real-time quota usage (e.g., `2 of 3 Branches Used`) based on the SaaS limit.
- **"Add Branch" Button & Modal**:
  - Creates a new physical branch location.
  - Inputs: Branch name, physical address, phone, GSTIN, FSSAI license number, tax rate, currency, receipt header/footer, token prefix (`T-`), and token reset time.
  - **Quota Enforcement**: Blocks creation and warns the Super Admin if the business has reached its maximum branch limit.
- **"Edit Branch" Button & Modal**: Modifies branch profile, operational parameters, tax rules, and local contact details.
- **"Active / Inactive" Status Toggle Button**:
  - Allows the Super Admin to pause or resume operations for a specific branch.
  - **Deactivation Confirmation Modal**: When clicking to make an active branch inactive, an explicit confirmation modal appears detailing:
    - *Staff Lockout*: All branch employees (`ADMIN`, `CASHIER`, `KITCHEN_STAFF`) are temporarily prevented from logging in.
    - *Customer QR Ordering Paused*: Public QR menus for that branch show a store-closed notice and prevent cart checkouts.
    - *Data Preservation*: All existing order history, reporting metrics, menu items, and accounting records remain completely safe and intact.
  - Re-activating the branch instantly restores full operational access and enables QR ordering.

### 3.4 Multi-Branch Admins Management (`/super-admin/admins`)
- **Store Manager Directory**: List of all store-level administrators across the enterprise.
- **"Add Admin" Button & Modal**:
  - Creates a new store manager (`ADMIN` role).
  - Assigns the manager to a specific branch location.
  - Sets secure login credentials.
- **Admin Controls**: Password reset modal, branch reassignment, and active status toggles.

### 3.5 Super Admin Fleet Reports (`/super-admin/reports`)
- **Aggregated vs. Branch Drilldown**: View consolidated brand financials or isolate individual branch performance.
- **Branch Comparison Matrix**: Ranks branches side-by-side by total revenue, order count, dine-in vs takeaway ratio, and customer feedback.
- **Cross-Branch Top Items**: Highlights the brand's best-selling products across all physical locations.

---

## 4. Single-Branch Admin Portal (`/admin`)

The Branch Admin portal is the command center for single-location store managers, handling day-to-day operations, menu design, staff management, and hardware setup.

### 4.1 Branch Dashboard (`/admin`)
- **Operational Cards**: Today's Gross Revenue, Total Orders, Cash vs. UPI payment breakdown, and Active Dine-In Table occupancy.
- **Hourly Sales Trend Chart**: Responsive area chart visualizing sales progression throughout the day with expanded top margins to prevent clipping high values (e.g., ₹20,000+).
- **Recent Orders Queue**: Live snapshot of incoming orders with customer order type, token number, items, and status indicators.

### 4.2 Menu Categories (`/admin/categories`)
- **Category Listing**: Shows category name, item count, sort order, and active status.
- **"Add Category" Modal**: Name, description, display sequence, and active/inactive toggle.
- **Edit & Archive**: Update category names or archive obsolete categories without deleting historical sales records.

### 4.3 Menu Items Management (`/admin/items`)
- **Product Catalog View**: Grid/table view featuring food photos, prices, category badges, preparation time, availability badges, and screen ordering tags (`#POS X`, `#QR Y`).
- **"86 / Out-of-Stock" Instant Toggle**:
  - One-click toggle switch on every item card.
  - Instantly marks the item unavailable across both the Customer QR menu and the Cashier POS terminal, preventing customers from ordering sold-out dishes.
- **"Add New Item" / "Edit Item" Modal**:
  - *Core Info*: Item name, description, price, category selector, preparation time (minutes).
  - *Dietary & Promotional Flags*: Vegetarian / Non-Vegetarian tag, Chef's Special badge, Today's Special badge.
  - *Featured / Starred Badge*: Toggle to feature item at the top of the menu with customizable badge text (e.g. "Bestseller", "Chef Pick") and priority sort order.
  - *Interactive Image Upload & Adjuster (`ImageAdjustModal.tsx`)*:
    - HTML5 Canvas-based cropping, zoom (1x to 3.5x), panning, and 90-degree rotation.
    - Aspect ratio presets (Square 1:1, Landscape 4:3, Banner 16:9).
    - Image compression and binary validation ensuring fast mobile loading.
  - *Customization & Modifier Groups*:
    - Add unlimited modifier groups (e.g., "Choose Size", "Extra Toppings", "Spice Level").
    - Group Rules: Single-select (radio buttons) vs. Multi-select (checkboxes).
    - Selection constraints: Required vs. Optional, minimum required selections, maximum allowed selections.
    - Individual addon pricing for each option (e.g., "Extra Cheese +₹30", "Large +₹50").
    - Modifier groups save directly to PostgreSQL and synchronize instantly to mobile ordering drawers and POS modals.
  - *Dual-Scope Screen Positioning*:
    - **Category Position (QR Menu)**: Number indicating where the item appears within its category on the customer mobile menu.
    - **POS Screen Position**: Number indicating where the item appears on the cashier's touch POS grid.
    - Governed by the Sequential Gap-Free & Cascading Reorder Engine (detailed in Section 5).

### 4.4 Tables & Dynamic QR Codes (`/admin/tables`)
- **Table Registry**: Manages physical tables with table number/name, seating capacity, and occupancy status.
- **Cryptographic QR Token Generation**: Each table generates a unique, tamper-proof cryptographic token (`qr_token`).
- **Visual QR Code Preview**: In-browser vector SVG render of the table QR code.
- **High-Resolution PNG Download**: One-click download of printable QR stand cards formatted with table number and brand branding.

### 4.5 Orders Ledger & Audit Trail (`/admin/orders`)
- **Comprehensive Searchable History**: Search orders by order number (`ORD-...`), reference (`QR-...`), token number (`#1`), or customer note.
- **Multi-Dimension Filters**: Filter by date range presets, order source (Counter POS vs. QR Mobile), order type (Dine-In vs. Takeaway), payment method (Cash vs. UPI), and status (`CONFIRMED`, `PREPARING`, `READY`, `COMPLETED`, `CANCELLED`).
- **Order Inspector Drawer**: Displays full itemization, applied modifiers, unit price snapshots, historical tax breakdown, cashier name, payment timestamps, and refund/cancellation notes.
- **Reprint Actions**: Independent reprint buttons for Customer Receipt and Kitchen Order Ticket (KOT).

### 4.6 Staff User Management (`/admin/users`)
- **Staff Directory**: List of all local branch staff with role badges (`ADMIN`, `CASHIER`, `KITCHEN_STAFF`) and active status.
- **"Add Staff Member" Modal**:
  - Name, email, password, and role selector.
  - Role scoping: Branch Admins cannot see or create `SUPER_ADMIN` or `SAAS_OWNER` accounts.
- **Account Controls**: Edit staff profile, reset staff passwords, and toggle active/inactive status to revoke terminal access.

### 4.7 Branch Settings & Hardware Configuration (`/admin/settings`)
- **Store Profile**: Branch name, physical address, phone, GSTIN, FSSAI license number.
- **Tax & Currency**: Currency symbol (`₹`), tax rate percentage (e.g. 5%), tax inclusive/exclusive toggle.
- **Token Configuration**: Custom token prefix (e.g. `T-`), daily token sequence reset time configured via a visual time picker (`HH:mm`, default `04:00 AM`).
- **Receipt Customization**: Editable receipt header (store branding, legal notices) and receipt footer (thank-you message, social handles).
- **Operating Hours & Schedule Engine**:
  - Day-by-day opening and closing schedule (Monday through Sunday).
  - "Emergency Store Closed" master toggle: Instantly closes ordering on customer mobile QR app while allowing staff to finish existing orders.
- **Hardware Thermal Printer Configuration**:
  - **Printer Routing Modes**:
    - *Single Printer*: Both Customer Receipts and Kitchen Tickets (KOT) print to the counter printer.
    - *Dual Printers*: Customer Receipts route to Counter Printer, while Kitchen Order Tickets automatically route to Kitchen Printer.
  - **Printer Interfaces**: Network (TCP/IP Port 9100), USB hardware driver, and Console simulation mode.
  - **"Test Print" Button**: Sends an immediate ESC/POS diagnostic slip to verify physical printer connectivity and alignment.

---

## 5. Dual-Scope Screen Positioning & Cascading Reorder Engine

The software features a dual-scope positioning engine allowing restaurant managers to control product display sequence on customer QR menus and cashier POS terminals independently.

### 5.1 Dual-Scope Structure
- **Scope 1: Category Position (QR Menu)**: Controls the vertical ordering of dishes within their specific category on customer mobile phones. Numbering begins at `#1` for each category.
- **Scope 2: POS Screen Position**: Controls the grid ordering of items across the cashier POS counter terminal across all menu items. Numbering begins at `#1` across the global catalog.

### 5.2 Strict Sequential Gap-Free Enforcement (`validateSequentialOrder`)
- The system enforces continuous sequential numbering and prevents users from skipping unfilled numbers.
- **Gap Rules & Precision Feedback**:
  - *Multiple gaps skipped* (e.g., assigning `#10` when only `#1` to `#5` exist):
    > *"Positions #6 to #9 in Burgers (QR Menu) are not filled yet. The next available position is #6. Please fill empty positions sequentially."*
  - *Single gap skipped* (e.g., assigning `#4` when only `#1` and `#2` exist):
    > *"Position #3 in POS Screen is not filled yet. Please assign position #3 before setting position #4."*
  - *First position missing* (e.g., assigning `#3` when no items are ordered yet):
    > *"Position #1 in POS Screen is empty. Numbering must start at #1 before assigning position #3."*
- **Non-Destructive Field State**:
  - When an invalid position is entered, the input field retains the user's typed number so they can see and edit it.
  - The input border highlights red, and the clear error message appears directly underneath the input field.
  - Form submission is blocked, preventing accidental saves with empty positions, and the modal **remains open**.

### 5.3 Automated Cascading Shifts (`applyCascadingShift`)
When an admin assigns a position that is already occupied by another dish:
- **Conflict Detection**: The system identifies the conflicting dish currently holding that position.
- **"Position Conflict" Modal (`ConfirmPositionConflictModal.tsx`)**:
  - Explains the conflict: `"[Conflicting Item]" is currently at position #X in [Scope]`.
  - Explains the consequence: `"[Target Item]" takes position #X. Items currently at position #X and above will shift to their next position (e.g. 1st goes to 2nd, 2nd goes to 3rd).`
- **"Force Set Position" Button**:
  - Clicking this button automatically shifts the conflicting dish and all subsequent items down by `+1` without creating any gaps.
  - When triggered from the "Save Item Changes" button, the shift is applied, the item is saved, and the modal **closes automatically** with a confirmation toast.

### 5.4 Dedicated Ordering Modals
- **"Configure QR Menu Order" Modal (Menu Items Page)**:
  - Category-scoped table list displaying all dishes in a chosen category.
  - In-line position inputs with live validation, duplicate detection, cascading shift support, "Clear All" button, and batch save.
- **"Set POS Order" Modal (POS Counter)**:
  - Full-menu ordering table allowing cashiers and managers to adjust the POS touch grid layout.
  - Includes search, category filters, live gap enforcement, conflict resolution modals, and batch database persistence.

---

## 6. Touchscreen Counter POS Terminal (`/pos`)

The Counter POS is an ultra-fast touch interface designed for high-volume cashier operations, order entry, and rapid cash/UPI settlement.

### 6.1 60/40 Split Touch Layout
- **Left Pane (60% - Product Catalog)**:
  - Instant live search bar filtering dishes by name or code.
  - Category tab strip allowing quick switching between food sections.
  - Touch-friendly item cards displaying dish photo, name, price, availability (86 tag), and customization indicator.
  - **"Set POS Order" Header Button**: Opens the full-catalog POS ordering configuration modal.
- **Right Pane (40% - Live Cart & Settlement)**:
  - Itemized cart list showing dish name, quantity steppers (`+` / `-`), applied modifiers, item notes, and remove button (`🗑️`).
  - Pricing breakdown: Subtotal, itemized taxes (e.g., 5% GST), discounts, and final Total Due.
  - Cash Change Calculator and tender settlement panel.

### 6.2 Item Customization Modal (`ItemCustomizationModal.tsx`)
- Triggered when touching an item with modifier groups.
- Displays single-select radio options and multi-select checkboxes with addon prices.
- Validates minimum and maximum modifier requirements before allowing addition to cart.
- Includes a freeform text input for customer special prep instructions (e.g., "Less spicy", "No onions").

### 6.3 Cash Change Return Calculator
- Quick Tender Preset Buttons: `₹100`, `₹200`, `₹500`, `₹2000`.
- Custom tender amount input.
- Real-time calculation and large high-contrast display of exact change to return to the customer.

### 6.4 Mandatory Order-Type Selection (`OrderTypeModal.tsx`)
- Prompted when the cashier clicks "Settle Order".
- Cashier must explicitly choose **Dine-In** or **Takeaway**.
- For Dine-In: Displays a visual table selector showing active tables and available seating.
- For Takeaway: Assigns a takeaway identifier while preserving fast checkout.

### 6.5 Atomic Token Generation & Instant Dual Printing
- Generates an atomic sequential daily token (`#1`, `#2` or `T-001`).
- Dispatches print jobs over Socket.IO to the physical thermal receipt printer:
  - **Customer Slip**: Itemized receipt with token number, order type, payment method, and change returned.
  - **Kitchen Ticket (KOT)**: Prep slip with large token number, table number, order type, modifiers, and customer notes.

---

## 7. Mobile Orders Cashier Dispatch Hub (`/mobile-orders`)

The Mobile Orders hub manages orders originating from customer smartphone QR scans, isolating payments and orchestrating kitchen calls.

### 7.1 Three Synchronized Order Queues
1. **"Pending Payments" Queue (Pay at Counter Orders)**:
   - Contains customer QR orders where the diner chose "Pay at Counter".
   - Displays official reference (`#QR-XXXX`), originating table, items, and total amount due.
   - **"Confirm Payment" Button**: Cashier collects Cash or verifies customer UPI, clicks confirm, and the system atomically issues the official token and dispatches the KOT to the kitchen.
2. **"Ready to Issue Token" Queue (Prepaid Online Orders)**:
   - Contains customer orders paid online via PhonePe UPI.
   - **"Issue Token" Button**: Cashier clicks to generate the daily token number, print slips, and send the order to the kitchen.
3. **"Confirmed / Printed" Queue**:
   - Active orders currently in the kitchen being prepared or ready for customer collection.
   - Shows live preparation status, elapsed minutes, and reprint actions.

### 7.2 Strict Online Payment Isolation
- In-progress or abandoned online payment attempts receive an internal pending ID (`ONLINE_PENDING-XXXX`) and **never** appear in the *Pending Payments* queue.
- Prevents cashier confusion and eliminates ghost orders from abandoned online checkout sessions.

### 7.3 Operational Tools
- **Quick Refresh Button**: Compact icon button between search and tabs that invalidates server query caches for instant manual database sync.
- **Audio Synthesizer Alerts**: Plays an audible alert chime when a new customer order arrives.
- **Voice Token Announcements**: In-browser speech synthesizer that announces ready token numbers over counter speakers.
- **Independent Slips Reprint**: Dedicated buttons to reprint Customer Receipt or KOT without altering token numbers.

---

## 8. Kitchen Display System / KDS (`/kitchen`)

The KDS replaces paper kitchen tickets with a real-time interactive digital Kanban board for chefs and kitchen staff.

### 8.1 Real-Time Kanban Columns
1. **Confirmed Orders**: Freshly paid orders waiting to start cooking.
2. **Preparing Now**: Orders actively on the grill or prep station.
3. **Ready for Pickup**: Cooked orders waiting for customer pickup or table service.

### 8.2 Ticket Cards & Cooking Details
- Displays large daily token number (e.g., `TOKEN #14`), order type badge (`DINE-IN` / `TAKEAWAY`), and table number.
- Elapsed preparation timer showing minutes since order confirmation.
- Clear item breakdown with highlighted modifier addons and special cooking notes.
- Action Buttons: "Start Preparing" (moves to Preparing) and "Mark Ready" (moves to Ready).

### 8.3 Column "Clear" Controls & Smart Previous-Day Detection
- Each column header features a dedicated, compact **"Clear"** button situated directly before the ticket count badge.
- **Clear Confirmation Modal**:
  - Automatically analyzes timestamps of tickets in that column.
  - Detects whether tickets belong to **Today** or are leftover tickets from **Previous Days**.
  - Provides smart options: **"Clear Older Only"** (clears yesterday's leftover tickets safely) vs. **"Clear All"** (clears entire column).
- **Batch Order Status API (`PATCH /api/orders/batch-status`)**:
  - Updates multiple tickets to completed in a single atomic database transaction.
  - Broadcasts Socket.IO updates instantly to all connected screens.

---

## 9. Customer QR Mobile Self-Ordering (`/order/t/:qrToken`)

The customer ordering app is a lightweight, zero-install mobile web application that runs directly in mobile Safari, Chrome, and Android browsers.

### 9.1 Table Recognition & Session Initialization
- Diner scans physical QR code on their table pointing to `/order/t/:qrToken`.
- The system automatically resolves the table number and branch location without requiring diner login or app downloads.

### 9.2 Sticky Operating Hours Banner
- If the restaurant is closed or ordering has not opened yet, a schedule alert banner is pinned permanently to the top of the mobile viewport.
- The banner stays fixed while scrolling the menu, informing diners of opening hours (e.g., "We are closed for today • Browsing menu only" or "Ordering opens today at 5:00 PM").
- Checkout buttons are disabled while the store is closed.

### 9.3 Category-Ordered Digital Menu
- Dishes appear strictly according to the assigned **Category Position (QR Menu)**.
- Fast category selector tabs and live item search bar.
- High-resolution food photography with dietary indicators (Veg green dot / Non-Veg red triangle).
- Bestseller, Chef's Special, and Starred promotional badges.

### 9.4 Modifier Customization Drawer
- Clicking an item opens a bottom drawer with customizable modifier groups (Single-select radio, Multi-select checkboxes).
- Shows live subtotal calculations as addons are toggled.
- Special instructions text area for dietary notes.

### 9.5 Mandatory Order-Type Card Selection (`OrderTypeSelectPage.tsx`)
- Before proceeding to payment, diners must select between **Dine-In** and **Takeaway** via large visual selection cards.
- Selecting Takeaway preserves the originating table for physical location tracking while ensuring the kitchen packages the food for carryout.

### 9.6 Payment Options (`PaymentSelectPage.tsx`)
- **Option 1: Pay Online (PhonePe UPI Gateway)**:
  - Seamless redirection to PhonePe UPI payment gateway (supporting Google Pay, PhonePe, Paytm, and BHIM).
  - Includes sandbox checkout simulation mode for testing.
  - *Abandoned Session Cleanup*: If the diner taps "Back" from the online checkout page, the pending session is automatically cancelled.
- **Option 2: Pay at Counter**:
  - Generates an immediate official Order Reference (`#QR-XXXX`).
  - Instructs the customer to pay at the counter cash register.

### 9.7 Real-Time Live Order Tracker (`OrderConfirmationPage.tsx`)
- Displays order reference, confirmed token number, items ordered, and live status progress bar (*Confirmed* -> *Preparing* -> *Ready for Pickup*).
- Updates in real-time via Socket.IO without requiring page refreshes.

---

## 10. Advanced Analytics & Master Reporting Suite

The reporting engine provides comprehensive financial and operational business intelligence across 9 specialized analytics tabs.

### 10.1 Reporting Tabs
1. **Overall Master Tab**: Executive summary aggregating total revenue, order counts, payment distributions, and top performers with a master workbook export.
2. **Daily Sales Tab**: Detailed audit of gross sales, net sales, taxes collected, discounts applied, completed orders, cancelled orders, and average order value (AOV).
3. **Payment Breakdown Tab**: Accurate breakdown comparing Cash collections against UPI and Online Gateway settlements.
4. **Top-Selling Items Tab**: Product leaderboard ranking menu items by quantity sold and total gross revenue.
5. **Category Contribution Tab**: Doughnut and bar charts illustrating the revenue share percentage of each food category.
6. **Order Channels Tab**: Compares Counter POS volume vs. Customer QR Mobile ordering, as well as Dine-In vs. Takeaway distribution.
7. **Hourly Rush Tab**: Heatmap and hourly bar chart detailing peak order volume and rush revenue hours throughout the day.
8. **Add-on & Upsells Tab**: Tracks modifier selection frequency, addon attachment rates, and total incremental revenue generated from customizations.
9. **Staff Performance Tab**: Audit of cashier throughput, showing orders processed, revenue collected, and average settlement speed per staff member.

### 10.2 Filter Presets & Master Excel Export
- **Quick Date Presets**: Today, Yesterday, Last 7 Days, Last 30 Days, and Custom Date Range picker with active preset highlighting.
- **Master Excel (`.xlsx`) Export**: Generates a professionally formatted multi-sheet Excel workbook containing all 9 analytical dimensions for accounting.
- **CSV Export**: Clean spreadsheet exports for quick data ingestion into external accounting tools.
- **Chart Layout Safeguards**: Expanded Recharts YAxis margins preventing high numeric figures (e.g. ₹20,000+) from being cut off.

---

## 11. Local Thermal Hardware Print Agent & Routing

The print agent is a dedicated Node.js background service (`print-agent/`) that bridges web orders to physical hardware thermal receipt printers.

### 11.1 Real-Time Socket Architecture
- Runs on the counter PC, Mac, or Raspberry Pi connected to thermal printers.
- Maintains a real-time Socket.IO link with the backend server.
- Supports automatic reconnection with exponential backoff if network connectivity drops.

### 11.2 ESC/POS Formatting & Dual-Slip Printing
- Generates native ESC/POS byte streams for standard 80mm thermal paper.
- **Consecutive Dual-Slip Sequence**:
  - *Customer Receipt*: Header branding, order number, token number, items, taxes, settlement info, footer message -> Partial paper cut.
  - *Kitchen Ticket (KOT)*: Large bold token number, order type, table number, item modifiers, customer special instructions -> Full paper cut.

### 11.3 Printer Routing Configurations
- **Single Printer Mode**: Routes both receipts and KOTs to one counter printer.
- **Dual Printer Mode**: Routes Customer Receipts to Counter Printer and Kitchen Tickets (KOT) to a dedicated kitchen printer over TCP/IP network or USB.
- **Virtual Console Mode**: Renders realistic thermal receipt previews directly in terminal with ASCII borders for development and debugging.

---

## 12. Security, Data Integrity & Concurrency Controls

- **Atomic Token Sequences**: Daily sequential token counters are locked within PostgreSQL transactions using `SELECT ... FOR UPDATE`, guaranteeing that two simultaneous orders can never receive identical token numbers.
- **Precision Monetary Math**: All financial records, item prices, taxes, and cart calculations use PostgreSQL `Decimal(10, 2)` types, preventing floating-point rounding errors.
- **Historical Snapshots**: Every line item in an order stores `item_name_snapshot` and `unit_price_snapshot`, ensuring historical accounting records remain unchanged even if product names or prices are edited later.
- **Password Security & Brute-Force Defense**: Passwords hashed with `bcryptjs` (10 salt rounds). Authentication endpoints feature IP rate limiting (15 requests per 15 minutes) and lockout protection.
- **Strict Role-Based Route Guards**: Client-side and server-side route guards block unauthorized access to administrative portals, with automatic session logout upon JWT expiration.

---

## 13. System Control & Button Reference Index

A summary reference of primary control buttons across administrative and operational interfaces:

| Interface | Control / Button | Action & Behavior |
| :--- | :--- | :--- |
| **SaaS Owner** | *Add Business* | Opens modal to onboard a new restaurant brand and assign branch quotas. |
| **SaaS Owner** | *Configure Limit* | Opens modal to adjust `max_branches`. Rejects values below currently active branch count. |
| **SaaS Owner** | *Active / Inactive Toggle* | Instantly activates or suspends a client business and all its branches. |
| **Super Admin** | *Branch Switcher Dropdown* | Switches between "All Branches" and individual branches with skeleton loaders. |
| **Super Admin** | *Add Branch* | Opens modal to provision a new branch location, enforcing SaaS branch limits. |
| **Super Admin** | *Active / Inactive Toggle* | Opens confirmation modal explaining staff lockout, QR pause, and data preservation before deactivating branch. |
| **Super Admin** | *Add Admin* | Creates store managers and assigns them to specific physical branches. |
| **Branch Admin** | *86 Toggle (Menu Items)* | Instantly marks an item out of stock across both QR mobile menu and POS terminal. |
| **Branch Admin** | *Add Item / Edit Item* | Opens product modal with image adjuster, modifier group builder, and dual-scope ordering. |
| **Branch Admin** | *Force Set Position* | Confirms position conflict, assigning target position and shifting conflicting items forward without gaps. |
| **Branch Admin** | *Configure QR Menu Order* | Opens category-wide table to reorder dishes for mobile diners with gap-free validation. |
| **Branch Admin** | *Emergency Store Closed* | Master toggle to close customer QR ordering while allowing staff to finish active orders. |
| **Branch Admin** | *Test Print* | Dispatches an ESC/POS diagnostic slip to verify thermal printer connectivity. |
| **Counter POS** | *Set POS Order* | Opens full-catalog POS ordering configuration modal with cascading conflict shift support. |
| **Counter POS** | *Tender Presets (₹100..₹2000)* | Auto-fills cash tendered and calculates exact customer change return. |
| **Counter POS** | *Settle Order* | Opens mandatory Dine-In / Takeaway modal, confirms payment, generates token, and prints slips. |
| **Mobile Orders** | *Confirm Payment* | Records counter payment for `#QR-XXXX` orders, issues token, and prints KOT. |
| **Mobile Orders** | *Quick Refresh* | Compact icon button clearing server-side query caches for immediate database sync. |
| **Kitchen KDS** | *Start Preparing* | Moves KOT card from Confirmed to Preparing with live elapsed timer. |
| **Kitchen KDS** | *Mark Ready* | Moves ticket to Ready for Pickup and triggers customer announcements. |
| **Kitchen KDS** | *Column Clear* | Opens modal detecting today's vs previous-day tickets with "Clear Older Only" vs "Clear All". |
| **Reports** | *Master Export* | Downloads formatted multi-sheet Excel (`.xlsx`) workbook containing all 9 analytics dimensions. |
