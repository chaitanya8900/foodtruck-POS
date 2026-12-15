# Customizing a customer QR menu

The original design is the default for prepaid and postpaid ordering. This folder supports opt-in branch designs. Start with the smallest change that fits the brief.

| Change | Edit |
| --- | --- |
| Navbar logo or branch design assignment | `branding.ts` |
| Colors, typeface, spacing, and branch-specific CSS | `theme.css` |
| Brand name, logo placement, and table badge layout | `Navbar.tsx` |
| Menu layout, search, categories, dish cards, and floating cart button | `MenuView.tsx` |

## Brand a single café

Place its logo alongside these files (for example, `orchard-logo.svg`). Import the asset in `branding.ts` and add an entry to the existing branch map. Use the branch UUID from the public table response's `business.id`. Every table QR at that branch shares this ID. Multiple branches of one café can use the same brand object.

```ts
import orchardLogo from './orchard-logo.svg';

const branchBrands: Readonly<Record<string, QrBrand>> = {
  'YOUR-BRANCH-UUID': { theme: 'orchard', logoUrl: orchardLogo },
};
```

Add overrides after the defaults in `theme.css`. Palette values are space-separated RGB channels so translucent buttons, borders, and focus rings inherit the same colors.

```css
[data-qr-brand="orchard"] {
  --qr-ink: 33 66 53;
  --qr-accent: 49 91 73;
  --qr-canvas: 248 245 235;
  --qr-font: Georgia, serif;
}

[data-qr-brand="orchard"] .qr-menu-item {
  border-radius: 0.75rem;
}
```

Unassigned branches always use the original menu, navbar, and checkout styling. Add a branch entry only when that customer requests a custom design. Omitting the logo or supplying an image that fails to load shows the utensils icon. The navbar always displays the configured business name.

## Redesign the menu layout

For a single café, create a component in this folder that accepts `MenuViewProps` and assign it to that brand's `menuView` property. Use the existing view as the reference. Keep the shared `MenuView.tsx` as the original design. For additional checkout styling, scope each rule under that customer’s `[data-qr-brand="…"]` selector.

The menu controller supplies the current search, filters, sorted items, table-category prices, availability, cart quantities, and callbacks. Render these values and connect controls to the supplied callbacks. Keep the browse-only and availability conditions, modifier editing, and enabled cart link. The controller owns navigation, cart mutations, and the customization drawer. The route and checkout pages own service selection, customer details, payment, and confirmation.

For a design-only prompt, point the agent to this folder and give it the branch ID, logo asset, and design reference. Ask it to use scoped CSS for checkout styling and to exercise the existing checkout paths after editing. The external payment screen and the staff POS have separate designs.

## Verify a redesign

From `frontend/`, run `npm run build` and `node --test test/*.test.mjs`. Preview a branded and an unassigned branch at phone width. Check search, modifiers, unavailable items, and the cart. On prepaid, verify Pay at Counter and online payment selection. On postpaid, verify table checkout and customer details. Also check a browse-only QR and a closed menu.
