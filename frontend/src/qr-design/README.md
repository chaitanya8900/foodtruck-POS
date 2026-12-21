# Customer QR menu designs

The classic views in this directory are the default for prepaid and postpaid branches. Each commissioned design lives under `branches/<design-slug>/`. Choose the design in source code using the branch UUID returned as `business.id` by the public table API. All QR codes resolving to that branch use the same design. No database or admin settings change is needed.

## Prepare a design handoff

1. Get the branch UUID and the design brief. For one design shared by several branches, get each branch UUID. Use a separate folder for a branch that needs its own look.
2. From `frontend/`, run the command below, substituting the actual ID. Supply additional IDs as extra arguments for a shared design. For an existing design, open its folder directly.
3. Give the design agent write access to the generated folder with its included copy of [the design-agent instructions](AGENTS.md). The classic views and application types can be supplied as read-only references. Each generated file already includes its props and the current working markup.
4. Review the diff, run the checks in the instructions, and release the frontend. A design takes effect when that frontend build is served.

```sh
npm run qr:design -- orchard-cafe 11111111-1111-4111-8111-111111111111
```

The generator starts with the classic screens and refuses to overwrite an existing folder. Vite discovers each `branches/*/design.ts` automatically. An omitted component falls back to the classic view. To return one branch to the classic design, remove its ID from the pack. A duplicate branch assignment is an error.

The customer menu, customization drawer, cart, service selector, prepaid payment selection, postpaid customer details, confirmation, and closed/suspended views are independently replaceable. The external payment handoff, public pickup board, and staff screens have their own interfaces.
