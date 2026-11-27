# Feature guide

This guide follows the work from business setup through ordering, payment, kitchen preparation, and reporting. For installation, demo accounts, and deployment, see the [README](README.md).

## Business and branch management

| Panel | Features |
| --- | --- |
| **SaaS Owner** | View the platform overview, onboard a restaurant business and its company owner, set branch quotas, suspend or reactivate businesses, manage subscription periods and renewals, and record subscription payments and invoice references. |
| **Super Admin** | View the company dashboard and reports, compare branches, create branches within the business quota, clone a menu from another branch in the organization, and create or reassign branch admins. Manage branch contact, tax, receipt, token, and operational settings. |
| **Branch Admin** | View sales and recent orders for the branch, maintain its menu, manage tables and staff, configure customer ordering, and work with order history, reports, and printers. |

The branch directory has a separate activation control. For a temporary customer-ordering pause, use **QR availability**. This allows staff to keep taking counter orders.

## Menu and merchandising

On **Admin → Categories**, manage category names, display order and visibility. On **Menu Items**, set prices, descriptions, category, dietary labels, availability and promotional badges. Mark a dish out of stock to stop new orders for it. Modifier groups support single or multiple choices, selection limits, required choices, availability and additional prices.

In **Edit Menu Item**, upload a food picture or adjust an existing picture. The framing dialog opens over the item editor and supports cropping, panning, zoom, rotation and aspect-ratio presets. The editor retains the starred-item and special badges.

### Where to change item positions

| Display | Admin control | What the saved sequence changes |
| --- | --- | --- |
| Featured dishes at the top of the customer menu | **Configure QR Order → ★ Featured Items** | The order among star-marked items |
| Dishes in a QR menu category | **Configure QR Order → category name** | The order within that category |
| Counter POS grid | **Set POS Order** on the POS page | The branch's POS item sequence |

**Menu Items** and **Tables & QRs** open the same QR ordering dialog. Start at position 1 and fill positions sequentially. If a position is occupied, the conflict dialog lets the admin confirm moving the item and shifting the affected positions. Save the selected list before switching categories. Both ordering dialogs keep a consistent size while switching categories. A successful save closes the dialog and updates the displayed order.

## Tables, QR links and service availability

**Tables & QRs** provides one unified QR per branch and a distinct QR for each table. Both resolve the branch menu through an opaque token in `/order/t/:qrToken`. The table QR also identifies the table on the order. Admins can create and edit tables, open their links, and download printable QR images.

| Control | Where to change it | Effect |
| --- | --- | --- |
| Branch Dine-In and Takeaway | **Super Admin → Manage Branches → Edit Branch → Operations** | Disabling a service makes it unavailable in both POS and customer QR order-type selection. |
| QR-only Dine-In and Takeaway | **Admin → Tables & QRs** | The admin can disable either service for QR customers while keeping it available at the counter. Only the super admin can restore a service disabled at branch level. |
| QR availability | **Tables & QRs** or **Edit Branch → Operations** | Both panels read and update the same branch setting. Switching availability off requires choosing a closure mode. |
| Ordering schedule | **Admin → Settings** | Configure daily hours and the **Close for Today** manual override. The customer menu shows the applicable closure message. |

**Show menu, pause ordering** lets customers browse and directs them to staff to order manually. **Hide menu and show closed sign** replaces the menu with a mobile closed-sign page and a brief opening animation. Reopening QR availability restores the normal schedule and service rules.

## Customer ordering and payment

1. Scan a branch or table QR. Browse featured dishes and categories, select modifiers, add preparation notes, and review the cart.
2. Choose an enabled **Dine-In** or **Takeaway** service. Orders started from a table QR retain their originating table.
3. Choose a payment flow below. The customer confirmation page refreshes order status automatically as payment, token and kitchen status change.

| Flow | Customer experience | Staff workflow |
| --- | --- | --- |
| **Pay at Counter** | Receive a QR order reference to show the cashier. | The order appears in **Pending Payments**. Confirm collection to issue the token and dispatch slips. |
| **Online UPI** | Checkout displays a UPI QR for the branch's configured receiving address and the server-calculated amount. A missing payee offers a counter-payment fallback. | An unpaid online attempt stays out of the counter collection queue. A verified successful callback records payment and assigns the token. **Mobile Orders** supports handling prepaid orders and printing. |

Checkout supports retry and switching an unpaid QR order to counter payment. The development sandbox can simulate success or failure. Production requires an authenticated callback. Duplicate successful callbacks are handled idempotently.

## Counter, kitchen and order history

- **Counter POS** — Search the catalog, filter by category, customize items, adjust quantities, and review subtotal, discounts and tax. Select an available service type and settle by cash or UPI. The cash calculator shows change. Confirmation displays the daily token and queues the customer receipt and kitchen order ticket (KOT).
- **Mobile Orders** — Monitor pending counter payments, prepaid orders and confirmed orders. Staff can refresh the queue, confirm payment, handle tokens, use audible alerts and reprint slips.
- **Kitchen Display** — Follow tickets from **Confirmed** to **Preparing** to **Ready for Pickup**. Cards show tokens, items, modifiers and preparation notes. Column clearing includes a confirmation and an option to clear older tickets when applicable.
- **Order History** — Search and filter branch orders, inspect item and payment details, and reprint receipts or KOTs. **Refresh order history** reloads the list in place.

## Reports and branch settings

**Reports** covers overall performance, daily sales, payment breakdown, top-selling items, category contribution, order channels, hourly activity, add-ons and staff performance. Use date presets or a custom range, download a multi-sheet Excel workbook, or export the selected report to CSV. Company owners also have branch comparison reports.

**Staff** lets a branch admin create and edit branch-level accounts, reset passwords, and enable or disable access. **Settings** includes business and tax details, receipt header and footer, daily token prefix and reset time, operating hours and printer configuration. Order items retain their item-name and unit-price snapshots for historical reporting.

## Thermal printing

The local agent connects to the backend over Socket.IO or authenticated HTTP polling. A confirmed counter sale automatically prints two documents by default, the customer Token followed by the kitchen KOT. Separate printers can handle the counter and kitchen. Switching off either automatic document adds its manual print button to the sale confirmation. Network, USB and console modes are available. Use **Test Print** in Settings to check the configured device. Admins can discover USB devices, probe a LAN printer, or run a simulated test against their draft settings. Each printer has its own paper width and cutter setting. Cashiers can check the branch print queue, retry a failed job, and request a marked copy. Changes to kitchen items produce update tickets. The queue distinguishes simulated output, transport submission and uncertain delivery. See the [printer guide](print-agent/README.md).

For QR orders paid online, customers receive a digital token. In **Mobile Orders → Ready for Token**, a branch admin can enable **Auto-print KOT's** for new payments. With the switch off (the default), POS staff select **Print KOT**. Both modes use the branch kitchen printer and queue one original KOT.

## Security and performance

The API checks staff roles and branch scope, validates public QR orders against branch settings and menu prices, and verifies payment callbacks. Staff account changes can require a fresh login. Deployed print agents authenticate for their assigned branch. See the [security guide](SECURITY.md) for production credentials and configuration.

The frontend loads pages and Excel export code on demand. The backend batches menu-position updates, generates daily tokens atomically per branch and business date, and limits default Prisma connections when using the Supabase session pooler. These measures reduce startup work and database round trips.
