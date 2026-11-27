# Branch thermal printing

Run one agent on a computer with access to the branch printers. Cashiers use the POS in their browser and can work on a different device.

## Install and pair

1. Upgrade the database before deploying the API. From `backend`, run `npx prisma db execute --schema prisma/schema.prisma --file prisma/print-delivery.sql` and `npx prisma generate`. Run the SQL on fresh databases after `prisma db push` as well. It installs the kitchen change triggers.
2. On the API host, set `PRINT_AGENT_TOKENS` to a JSON object mapping each branch UUID to a separate random secret. Generate a secret per branch with `openssl rand -hex 32`. A single-branch installation can use `PRINT_AGENT_BUSINESS_ID` and `AGENT_TOKEN`. Restart the API after changing its environment.
3. On the branch computer, install Node.js and run `npm ci` in `print-agent`. Copy `.env.example` to `.env`. Set `BUSINESS_ID` to the branch UUID, `AGENT_TOKEN` to that branch's secret and `BACKEND_URL` to the API origin. Use HTTPS for remote connections. Keep these secrets on the API and agent computers.
4. Run `npm run build` and `npm start` in the agent directory. Keep the process running during service. For unattended operation, configure the host's service manager to start it on boot and restart it on failure.
5. In **Admin → Settings → Connect a Printer**, choose one printer for both documents or configure the counter and kitchen separately. Use **Check printer connection**, run a test slip, inspect its output, and save. Saved settings override agent environment defaults. Enable each desired automatic document.

Local development uses Socket.IO. Vercel uses authenticated HTTPS polling with a PostgreSQL-backed agent lease and settings command mailbox. Point `BACKEND_URL` at the deployed origin that serves `/api`. The agent defaults to polling for HTTPS URLs. For other hosts, choose the same mode at both ends: `PRINT_AGENT_TRANSPORT=http` on the API and `AGENT_TRANSPORT=http` on the agent for polling, or `socket` on both for a persistent Socket.IO service. Restart after changing modes. A polling agent that loses power releases its branch lease after 45 seconds.

## Printers and delivery

| Connection | How to configure and check it |
| --- | --- |
| LAN or Wi-Fi | Enable raw ESC/POS on the printer. Enter its reachable IP and TCP port, often 9100. A successful probe means the port accepted a connection. |
| Direct USB | Attach a USB printer-class device to the agent, select **Find USB printers**, and choose its identifier. Dual USB requires a separate device for each purpose. The native `usb` package needs access to the printer interface. Linux may need device permissions, and Windows requires a compatible libusb driver. A change of USB port can require selecting the device again. |
| Simulator | Select Simulator in Settings and read the rendered slip in the agent console. It uses the same receipt/KOT renderer as USB and TCP. Set `PRINT_SIMULATOR_FAULT=offline` or `unknown` on the agent to exercise failure handling. Clear it and restart the agent to resume. |

The agent uses 32 columns on 58 mm paper and 48 on 80 mm. The cutter setting applies independently to each printer. KOTs include kitchen instructions, modifiers, quantities, table, token and order reference. A changed line identifies what to replace, an added or removed line appears on an update ticket, and cancelling a previously dispatched order queues a cancellation slip. The first change to a pre-upgrade KOT without an item snapshot produces a revised full ticket.

## At the counter

Finalizing a counter sale records its configured documents in the branch queue. Both documents print automatically by default. A single printer receives the customer Token first and the KOT next. If an automatic document is switched off, the sale confirmation offers **Print Token** or **Print KOT** for that document. **POS → Print queue** shows the latest 100 jobs in that branch. A marked reprint uses the existing token and invoice. A kitchen reprint is a full ticket for the order. Older jobs remain stored in the database.

QR orders paid online give the customer a digital token. Branch admins can confirm a change to **Auto-print KOT's** in **Mobile Orders → Ready for Token**. It defaults to off. Staff release waiting orders with **Print KOT**. When enabled, each new verified online payment queues its kitchen ticket even if the POS is closed.

| Status | Action |
| --- | --- |
| Pending | The job is saved. Check the agent connection if it stays pending. A kitchen update can also be waiting for an earlier ticket. |
| Printing | The agent has claimed the job. |
| Simulated | The agent rendered the slip in its console. |
| Submitted | The local transport accepted the bytes. Check paper output on the printer. |
| Failed | The transfer failed before submission or the order was cancelled. Restore the printer and retry eligible jobs from the queue. |
| Unknown | Delivery may already have happened. If the complete ticket is on paper, confirm receipt in the queue. Otherwise confirm that another copy is needed and retry. An interrupted claim enters this state after two minutes when the queue is checked. |

## Verification

From the repository root, with dependencies installed in all three projects:

```sh
npm --prefix print-agent test
npm --prefix backend run test:printing
npm --prefix frontend run test:printing
```

The integration suite starts a temporary loopback PostgreSQL server, the Express API, two branch agents and a TCP receiver. It runs once with Socket.IO and again with the HTTP polling protocol. It exercises checkout, branch routing, permissions, offline queues, change tickets, reprints and recovery. The frontend test renders the sale confirmation controls for all four automatic-print combinations. Unit tests inspect ESC/POS bytes and receipt text at both widths and exercise USB status and transfer callbacks with a driver double.

Real paper output, character rendering, margins, cutter behaviour, model-specific USB drivers and device-reported status still require a test on the intended hardware. Raw TCP submission has no universal paper-output acknowledgement. USB status is queried when the printer supports it. Printer character sets vary, especially for non-ASCII text.
