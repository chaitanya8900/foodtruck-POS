# Designing one business’s customer QR menu

Use this guide with the branch design folder provided by the maintainer. It applies to both prepaid and postpaid. A brief can change typography, copy, colors, logos, artwork, page width, hierarchy, card layout, spacing, and placement of controls. The application supplies the real menu, ordering state, and actions.

## Scope of a design task

Work inside the named `branches/<slug>/` folder. Files at the root of `qr-design/` serve every unassigned branch. The generated component files are independent copies you can redesign. Keep the exported component prop contracts compatible. If a file is absent from a smaller pack, copy its classic counterpart into the pack and register it in the local `design.ts`.

The maintainer supplies the branch assignment. Multiple UUIDs in `design.ts` deliberately share one design. Confirm that the requested branch is among them before editing a shared pack. When only one branch needs different styling, the maintainer can move its ID into a separate pack. A QR token, table number, business name, and billing mode are unsuitable as assignment keys.

## Which file to edit

| File in the pack | Design responsibility | Keep connected |
| --- | --- | --- |
| `design.ts` | Component choices, optional logo, stylesheet root class | Assigned branch UUIDs and component signatures |
| `theme.module.css` | Palette, background, font faces, spacing and responsive layout | Root selector on every rule targeting page elements |
| `Navbar.tsx` | Identity, logo, table badge, header text | Dynamic business and table names, missing-logo fallback, table-scan notice |
| `ShellView.tsx` | Page frame, responsive width, sticky header and footer | Render `header`, `children`, and the live ordering-status banner. Attach `topBarRef` to the measured header and keep the height offset in sync for sticky filters |
| `MenuView.tsx` | Search, diet and category filters, featured dishes, cards or lists, cart entry | Use the supplied filtered collections, item prices, stock flags, cart quantities and action callbacks |
| `ModifierView.tsx` | Dish options, selection states, prices, cooking notes, add/update action | Render required groups, availability, selection limits, validation errors and the total. Wire selection, close and confirm to the supplied handlers |
| `CartView.tsx` | Empty cart, line items, quantities, notes, bill summary and next action | Preserve customization lines, remove/clear actions, tax, totals, open/closed state and fixed table service |
| `ServiceView.tsx` | Dine-in and takeaway choice | Respect each enabled flag, current selection and continue handler |
| `PaymentView.tsx` | Prepaid payment selection and requested contact fields | Keep both cards visible. Gray out and disable each method when its `paymentMethods` flag is false. When `paymentOption` is null, show the contact-staff message and keep submission disabled. Preserve conditional fields, validation and pending state |
| `DetailsView.tsx` | Postpaid table details and order submission | Keep the controlled form, current table, required fields, open-table phone hint, back action, errors and submission state |
| `ConfirmationView.tsx` | Receipt, status, token or reference, return-to-menu action | Distinguish paid, pending, cancelled and table orders. Use the supplied order values and actions |
| `RestrictionView.tsx` | Closed or suspended menu | Explain how customers can order and preserve the supplied refresh action when suspended |

## Implementing the brief

- Keep assets in the branch folder. Import the logo into `design.ts` and set `logoUrl` on its default export. Use local, licensed fonts and images. Apply a branch-specific font-family name when defining a local font face.
- Use the CSS module's `.root` for branch-wide styles. For example, `.root[data-qr-brand] { --qr-ink: 33 66 53; --qr-font: Georgia, serif; }` and `.root :global(.qr-menu-item) { border-radius: 1rem; }`. The classic JSX also contains explicit utility colors. Update those classes in the branch copy for a complete redesign. Use component classes or CSS variables for additional tokens. Unscoped element selectors and global stylesheets can affect other branches and staff screens.
- Change JSX structure freely inside a view. For example, dishes can be horizontal rows, a grid, or photo-led cards. Keep search and category filtering connected to their supplied setters. Preserve featured badges and filtered states. Use `formatCurrency` and the prices supplied for that table.
- Keep cart, navigation and payment actions attached to the supplied callbacks. Order submission belongs in the controller. Avoid direct API calls, route construction, database clients, cart-store imports, local-storage writes, recalculated totals and substitute checkout logic. Design-only state such as opening an accordion can stay inside a component.
- Keep hidden and disabled states meaningful. A browse-only menu has no ordering controls. Unavailable dishes and modifier options cannot be ordered. A closed branch can allow browsing while checkout is disabled. A suspended branch displays its restriction message. Preserve the conditional markup when changing its styling.
- Keep the public table identity, required contact fields, accessible labels, errors, keyboard controls and visible focus states. Keep all actions reachable on a narrow phone and in long menus. Test long business names, table names, prices, empty results, logo failure and missing dish photos.

## Fixed customer journeys

**Prepaid.** Menu → optional dish customization → cart → enabled service type → payment selection → order confirmation. Online payment may require the configured name and/or phone fields, followed by the existing payment handoff. Pay at Counter follows its existing reference and token flow. Display the actual payment and token states.

**Postpaid.** Table menu → optional dish customization → cart → service type when required → customer details → table order confirmation. An existing table service can take the customer directly from the cart to details. Follow-up orders use the phone-number check. The unified QR can require scanning a table QR before ordering. Keep the table-specific prices and menu restrictions from the controller.

## Verify and hand back

From `frontend/`, run `npm run build` and `node --test test/*.mjs`. In a test installation, preview the target branch and an unassigned branch. On the target, check the whole applicable journey at phone width, including unavailable items, a required modifier, cart edits and the back buttons. For shared designs check both billing modes when assigned. Check browse-only and closed states. Use the payment sandbox for an online payment test. Report the branch IDs, files edited, checks performed and any paths you could not exercise.

## Example prompt

“Customize only the supplied Orchard Café branch design folder. Use the attached logo, a cream background, forest-green headings, a serif display font and compact photo-led dish cards. Carry that style through the cart and checkout. Follow AGENTS.md, retain the supplied actions and state conditions, and verify the target and classic designs. Return the changed design files and test results.”
