# Feature guide

This guide follows the work from business setup through ordering, payment, kitchen preparation, and reporting. For installation, demo accounts, and deployment, see the [README](README.md).

## Business and branch management

| Panel | Features |
| --- | --- |
| **SaaS Owner** | View the platform overview, onboard a restaurant business and its company owner, set branch quotas, suspend or reactivate businesses, manage subscription periods and renewals, and record subscription payments and invoice references. |
| **Super Admin** | View the company dashboard and reports, compare branches, create branches within the business quota, clone a menu from another branch in the organization, and create or reassign branch admins. Manage branch contact, tax, receipt, token, and operational settings. |
| **Branch Admin** | View sales and recent orders for the branch, maintain its menu, manage tables and staff, configure customer ordering, and work with order history, reports, and printers. |

Expand the branch count in **Businesses & Branch Limits** to see headquarters and its branches. Each branch’s pencil opens the staff and table limits editor. The table limit counts active and inactive tables across all seating categories. The unified QR uses no slot. Leave the limit blank for unlimited tables or set it to zero to block new tables. Lowering the limit preserves existing tables, QR codes and orders. At capacity, **Tables & QRs** shows a warning and disables table creation. At capacity, **Users & Staff** disables **Add Staff Member** and shows a red message directing the admin to the Super Admin. The same rules apply to prepaid and postpaid branches. Disabling a staff profile frees a place. Reactivation requires an available place.

The branch directory has a separate activation control. For a temporary customer-ordering pause, use **QR availability**. This allows staff to keep taking counter orders.

## Postpaid table categories

In **Tables & QRs**, rename General to the name of your existing seating area and add other categories, such as AC. Choose a category when registering a table. Each category can have its own Table 01 with its own QR. Table Management, Mobile Orders, and the POS table selector group tables by category.

Use the pencil beside a table category to choose which menu categories its tables serve. The table QR and POS category selector show items from the checked categories, including in **All Items**. Staff can browse another category in the POS and still assign the order to the original table. New table categories initially serve the full menu.

When a branch has multiple categories, **Menu Items** shows a price for each one. A category uses the base price until the admin sets a different amount. A table QR shows its category’s prices. The unified QR shows base prices. In the postpaid POS, the table category dropdown sets the menu prices and puts that category first in the table picker. The terminal remembers the selection for each staff member and branch. Selecting a table sets the cart prices for that table’s category. If it differs from the menu category, a notice above the cart identifies both price lists. Saved tickets retain the price charged for each item.

## Menu and merchandising

On **Admin → Categories**, manage category names, display order and visibility. Hiding a menu category removes its items from POS and customer QR menus. Checkout also checks visibility for items already in a cart. On **Menu Items**, set prices, descriptions, category, dietary labels, availability and promotional badges. Click **In Stock** on an item card to pause POS and QR orders until the branch’s next local midnight. To keep a dish unavailable indefinitely, choose **Out of Stock Until I Change It** in the item editor. Click **Out of Stock** on the card to restore either kind of hold immediately. Modifier groups support single or multiple choices, selection limits, required choices, availability and additional prices.

In **Edit Menu Item**, upload a food picture or adjust an existing picture. The framing dialog opens over the item editor and supports cropping, panning, zoom, rotation and aspect-ratio presets. The editor retains the starred-item and special badges.

### Where to change item positions

| Display | Admin control | What the saved sequence changes |
| --- | --- | --- |
| Featured dishes at the top of the customer menu | **Configure QR Order → ★ Featured Items** | The order among star-marked items |
| Dishes in a QR menu category | **Configure QR Order → category name** | The order within that category |
| Counter POS grid | **Set POS Order** on Counter POS or **Configure POS Order** on Menu Items | The branch's POS item sequence |

**Menu Items** and **Tables & QRs** open the same QR ordering dialog. Enter the final positions for several items in one edit. Other ranked items shift to make room. If two edited items request the same position within a list, **Check item positions** identifies the conflict and lets the admin return to the draft. QR edits can span categories before saving. A successful save closes the dialog and updates the display.

## Tables, QR links and service availability

**Tables & QRs** provides one unified QR per branch and a distinct QR for each table. Both resolve the branch menu through an opaque token in `/order/t/:qrToken`. The table QR also identifies the table on the order. Admins can create and edit tables, open their links, and download printable QR images.

| Control | Where to change it | Effect |
| --- | --- | --- |
| Branch Dine-In and Takeaway | **Super Admin → Manage Branches → Edit Branch → Operations** | Disabling a service makes it unavailable in both POS and customer QR order-type selection. |
| QR-only Dine-In and Takeaway | **Admin → Tables & QRs** | The admin can disable either service for QR customers while keeping it available at the counter. Only the super admin can restore a service disabled at branch level. |
| QR availability | **Tables & QRs** or **Edit Branch → Operations** | Both panels read and update the same branch setting. Switching availability off requires choosing a closure mode. |
| Ordering schedule | **Admin → Settings** | Configure daily hours and the **Close for Today** manual override. The customer menu shows the applicable closure message. |

**Show menu, pause ordering** lets customers browse and directs them to staff to order manually. **Hide menu and show closed sign** replaces the menu with a mobile closed-sign page and a brief opening animation. Reopening QR availability restores the normal schedule and service rules.

## Prepaid customer ordering and payment

1. Scan a branch or table QR. Browse featured dishes and categories, select modifiers, add preparation notes, and review the cart.
2. Choose an enabled **Dine-In** or **Takeaway** service. Orders started from a table QR retain their originating table.
3. Choose a payment flow below. The customer confirmation page refreshes order status automatically as payment, token and kitchen status change.

| Flow | Customer experience | Staff workflow |
| --- | --- | --- |
| **Pay at Counter** | Receive a QR order reference to show the cashier. | The order appears in **Pending Payments**. Staff select Cash, UPI, Card or Multi-pay in **Confirm Payment**. The amount fields use the same rules as prepaid POS. Confirmation issues the token and dispatches the slips. |
| **Online UPI** | Checkout displays a UPI QR for the branch's configured receiving address and the server-calculated amount. A missing payee offers a counter-payment fallback. | An unpaid online attempt stays out of the counter collection queue. A verified successful callback records payment and assigns the token. **Mobile Orders** supports handling prepaid orders and printing. |

In prepaid branches, **Tables & QRs → QR payment methods** lets admins switch **Online Payment (UPI)** and **Pay at Counter** on or off independently. Both start on. Table and unified QR menus gray out disabled methods and select an available method automatically. With both off, customers can browse and see a message to contact staff at checkout. Staff can still collect existing payments and use the POS.

In prepaid branches, admins can use **Tables & QRs → Customer details for online QR payments** to require a name, a phone number, or both. Both checkboxes start unchecked. Customers enter the selected details under **Pay Online (UPI)** before continuing to payment.

Checkout supports retry and switching an unpaid QR order to counter payment. The development sandbox can simulate success or failure. Production requires an authenticated callback. Duplicate successful callbacks are handled idempotently.

## Counter, kitchen and order history

- **Counter POS** — Search the catalog, filter by category, customize items, adjust quantities, and review subtotal, discounts and tax. At a prepaid branch, select an available service type and settle by Cash, UPI, Card or Multi-pay. In prepaid POS and postpaid Collect Payment, a blank single-method amount assumes exact payment. Entered amounts must cover the bill. Multi-pay accepts two or more methods, returns excess as change up to the cash received, and records any remaining electronic overpayment against its method. Staff record card payments after approval on the external terminal. Paid receipts and collection reports show the amount for each method. The cash calculator shows change. Confirmation displays the daily token and queues the customer receipt and kitchen order ticket (KOT).
- **Mobile Orders** — At prepaid branches, use Pending Payments, Ready for Token and Confirmed. Staff can refresh the queue, confirm payment, handle tokens, use audible alerts and reprint slips. **Clear** empties the branch’s Confirmed list while preserving Order History and kitchen tickets. Newly confirmed orders appear normally.
- **Kitchen Display** — Follow tickets from **Confirmed** to **Preparing** to **Ready for Pickup**. Cards show tokens, items, modifiers and preparation notes. Each ticket advances immediately on screen while its update is saved. Other tickets remain actionable. Staff can refresh confirmed orders. Column clearing includes a confirmation and an option to clear older tickets when applicable.
- **Order History** — Search and filter branch orders, inspect item and payment details, and reprint receipts or KOTs. **Refresh order history** reloads the list in place.

### Prepaid pickup display

In **Kitchen KOT**, select **Open pickup display**. Open that link in the pickup TV’s browser and select the full-screen icon. The TV needs network access and can run without a staff login. It checks the kitchen every five seconds. **Start preparing** lists the token under Preparing, **Mark as ready** moves it to Ready for pickup, and **Handover** removes it. Each column rotates through additional tokens during busy periods.

## Reports and branch settings

The branch dashboard shows today’s revenue, order count, cash collections, UPI collections, card collections and order sources. In postpaid mode, the dashboard counts each paid bill once, even when it combines several orders at a table. A split payment contributes its individual amounts to each collection method. The sales trend covers seven days and the top-selling items cover the current month.

**Reports** covers overall performance, daily sales, payment breakdown, top-selling items, category contribution, order channels, hourly activity, add-ons and staff performance. Use date presets or a custom range, download a multi-sheet Excel workbook, or export the selected report to CSV. Company owners can compare their assigned branches. An empty branch selection returns no branch data.

**Staff** lets a branch admin create and edit branch-level accounts, reset passwords, and enable or disable access. **Settings** includes business and tax details, receipt header and footer, daily token prefix and reset time, operating hours and printer configuration. Order items retain their item-name and unit-price snapshots for historical reporting.

## Thermal printing

The local agent connects to the backend over Socket.IO or authenticated HTTP polling. A confirmed prepaid counter sale automatically prints two documents by default, the customer Token followed by the kitchen KOT. Separate printers can handle the counter and kitchen. Switching off either automatic document adds its manual print button to the sale confirmation. Network, USB and console modes are available. Use **Test Print** in Settings to check the configured device. Admins can discover USB devices, probe a LAN printer, or run a simulated test against their draft settings. Each printer has its own paper width and cutter setting. Cashiers can check the branch print queue, retry a failed job, and request a marked copy. Changes to kitchen items produce update tickets. The queue distinguishes simulated output, transport submission and uncertain delivery. See the [printer guide](print-agent/README.md).

### Automatic kitchen tickets from QR orders

| Branch mode | Where the branch admin sets **Auto-print KOT's** | When the server queues the KOT |
| --- | --- | --- |
| Prepaid | **Mobile Orders → Ready for Token** | When online payment succeeds and the customer receives their digital token. |
| Postpaid | **Mobile Orders** on the table board | When the customer places each table QR order, including additional orders at an occupied table. The ticket stays open for billing. |

The settings are separate for each branch and mode. Both default to off, and the admin confirms each change. With automatic printing off, staff select **Print KOT** for each waiting ticket. Enabling it affects future tickets. Staff can still release tickets already waiting, and disabling it leaves queued jobs in the print queue.

## Security and performance

The API checks staff roles and branch scope, validates public QR orders against branch settings and menu prices, and verifies payment callbacks. Staff account changes can require a fresh login. Deployed print agents authenticate for their assigned branch. See the [security guide](SECURITY.md) for production credentials and configuration.

The frontend loads pages and Excel export code on demand. The backend batches menu-position updates, generates daily tokens atomically per branch and business date, and limits default Prisma connections when using the Supabase session pooler. These measures reduce startup work and database round trips.

## Postpaid counter and table service

The super admin chooses **Prepaid** or **Postpaid** when creating or editing a branch. Switching modes requires confirmation. Settle open postpaid tickets before switching back to Prepaid. Postpaid branches use a configurable bill prefix and daily reset time. Counter and QR sales share the branch’s bill sequence.

| Entry point | How a ticket opens | How it reaches the kitchen |
| --- | --- | --- |
| **Counter POS** | Staff add items, select a table for each ticket and confirm the service type. The picker highlights occupied tables with their open-order count. The next order remembers the cashier’s last service type for that branch. | **Confirm & Print** queues the KOT and confirms the table name. Payment comes later. |
| **Table QR** | The first customer order collects service type, name and phone number. Further QR orders at the table reuse the name and service type and require the same phone number until settlement. The unified branch QR offers browsing only. | Staff select **Print KOT**, or the server queues it automatically according to the branch setting. Mobile Orders and the affected table tile glow while a QR ticket awaits its first KOT. |

**Table Management** and **Mobile Orders** show the same open tickets, quantities, KOT statuses and combined total for each table. The refresh icon beside **Clear table** reloads the open popup. Staff can delete a ticket before its KOT is queued, or clear the whole table if none of its tickets has a queued KOT. Both actions require confirmation.

### Collecting payment

Open the table and select **Print Bill**. The **Collect payment** popup offers three actions.

| Action | Result |
| --- | --- |
| **Print Bill** | Queues an itemized **Unpaid Table Bill** showing the amount due. No payment method is required. The table stays open for further orders. |
| **Record payment** | Records Cash, UPI, Card or Multi-pay, assigns the final bill number and closes the reviewed tickets as one sale. |
| **Record payment & print bill** | Records the payment, closes the table and queues the numbered paid receipt. |

If a QR order has no queued KOT, the popup lists the items and asks staff to confirm they have already been served before recording payment. For items that still need preparation, go back and select **Print KOT** first. Staff can print an unpaid bill without that confirmation.

If another ticket arrives during payment review, staff must review the updated table before settling. History and sales reports include the combined sale after settlement. Kitchen tickets already in preparation can finish after the bill is settled.

### Staff access and drafts

Postpaid cashiers see **POS → Table Management → Mobile Orders**. Prepaid cashiers see **POS → Mobile Orders**. Supervisors see the cashier pages for their branch mode plus **Kitchen**, where they can start preparation, mark orders ready and hand them over. Kitchen staff see only **Kitchen**. Branch admins also have kitchen and management access. On a shared browser, each cashier’s counter cart and order notes are saved separately for their branch and account. Returning to the same account restores its draft.
