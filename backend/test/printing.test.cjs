// Runs the real API and agents against a disposable loopback database and TCP printer.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const net = require('node:net');
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');

const secret = () => randomBytes(32).toString('hex');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function port() {
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function until(check, label) {
  for (let n = 0; n < 120; n++) {
    const result = await check();
    if (result) return result;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + label);
}

for (const transport of ['socket', 'http'])
  test(
    transport + ' checkout, routing, recovery, KOT changes and permissions',
    { timeout: 150000 },
    async (t) => {
      const { default: Postgres } = await import('embedded-postgres');
      const dir = await mkdtemp(path.join(tmpdir(), 'pos-print-'));
      const pgPort = await port(),
        apiPort = await port();
      const root = path.resolve(__dirname, '..'),
        agentDir = path.resolve(root, '../print-agent');
      const pg = new Postgres({
        databaseDir: path.join(dir, 'db'),
        port: pgPort,
        user: 'postgres',
        password: 'test',
        persistent: false,
        onLog: () => {},
        onError: () => {},
      });
      const url = 'postgresql://postgres:test@127.0.0.1:' + pgPort + '/postgres';
      const apiUrl = 'http://127.0.0.1:' + apiPort;
      const branchA = randomUUID(),
        branchB = randomUUID(),
        tokens = { [branchA]: secret(), [branchB]: secret() };
      const env = {
        ...process.env,
        DATABASE_URL: url,
        DIRECT_URL: url,
        PORT: String(apiPort),
        NODE_ENV: 'test',
        PRINT_AGENT_TRANSPORT: transport,
        AGENT_TRANSPORT: transport,
        JWT_SECRET: secret(),
        PRINT_AGENT_TOKENS: JSON.stringify(tokens),
        VERCEL: '',
        LOG_LEVEL: 'error',
        SUPABASE_URL: '',
        SUPABASE_SERVICE_ROLE_KEY: '',
      };
      const children = [];
      function launch(cwd, extra = {}) {
        const child = spawn(process.execPath, ['dist/index.js'], {
          cwd,
          env: { ...env, ...extra },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        child.isAgent = cwd === agentDir;
        child.logs = '';
        for (const stream of [child.stdout, child.stderr])
          stream.on('data', (b) => (child.logs = (child.logs + b).slice(-24000)));
        children.push(child);
        return child;
      }
      function startAgent(id, fault = '') {
        return launch(agentDir, {
          BACKEND_URL: apiUrl,
          BUSINESS_ID: id,
          AGENT_TOKEN: tokens[id],
          PRINTER_TYPE: 'console',
          MAX_RETRY_ATTEMPTS: '1',
          RECONNECT_INTERVAL: '1000',
          PRINT_SIMULATOR_FAULT: fault,
        });
      }
      async function stop(child) {
        if (child.exitCode === null && child.signalCode === null) {
          const exit = once(child, 'exit');
          child.kill(child.isAgent ? 'SIGTERM' : 'SIGKILL');
          await exit;
        }
      }
      const db = new PrismaClient({ datasources: { db: { url } } });
      const slips = [];
      const sink = net.createServer((socket) => {
        const chunks = [];
        socket.on('data', (b) => chunks.push(b));
        socket.on('end', () => {
          if (chunks.length) slips.push(Buffer.concat(chunks));
        });
      });
      try {
        await pg.initialise();
        await pg.start();
        const prisma = (args) =>
          execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), ...args], {
            env,
            cwd: root,
            stdio: 'pipe',
          });
        prisma(['db', 'push', '--skip-generate']);
        prisma(['db', 'execute', '--schema', 'prisma/schema.prisma', '--file', 'prisma/print-delivery.sql']);
        sink.listen(0, '127.0.0.1');
        await once(sink, 'listening');
        launch(root);
        await until(
          async () =>
            fetch(apiUrl + '/health')
              .then((r) => r.ok)
              .catch(() => false),
          'API startup',
        );
        async function fixture(id, name) {
          await db.business.create({ data: { id, name } });
          const category = await db.menuCategory.create({ data: { business_id: id, name: 'Lunch' } });
          const item = await db.menuItem.create({
            data: { business_id: id, category_id: category.id, name, price: 100 },
          });
          async function user(role) {
            const u = await db.user.create({
              data: {
                role,
                business_id: id,
                name: role,
                email: randomUUID() + '@example.test',
                password_hash: 'unused',
              },
            });
            return jwt.sign({ userId: u.id, accountVersion: u.updated_at.getTime() }, env.JWT_SECRET, {
              expiresIn: '5m',
            });
          }
          return {
            owner: await user('SUPER_ADMIN'),
            admin: await user('ADMIN'),
            staff: await user('CASHIER'),
            kitchen: await user('KITCHEN_STAFF'),
            item: item.id,
          };
        }
        async function call(token, route, method = 'GET', body, status = 200) {
          const r = await fetch(apiUrl + '/api/' + route, {
            method,
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: body && JSON.stringify(body),
          });
          const payload = await r.json();
          assert.equal(r.status, status, method + ' ' + route + ' ' + JSON.stringify(payload));
          return payload.data;
        }
        const A = await fixture(branchA, 'Alpha'),
          B = await fixture(branchB, 'Bravo');
        await db.business.update({where:{id:branchB},data:{parent_business_id:branchA}});
        const outsider=await fixture(randomUUID(),'Independent');
        const sim = { interfaceType: 'console', paperWidth: 58, autoCut: false };
        const single = { setupMode: 'single', counterPrinter: sim };
        const dual = {
          setupMode: 'dual',
          counterPrinter: sim,
          kitchenPrinter: {
            interfaceType: 'network',
            ip: '127.0.0.1',
            port: sink.address().port,
            paperWidth: 80,
            autoCut: true,
          },
        };
        const config = (user, value, status) => call(user, 'settings/printers', 'PUT', value, status);
        await config(A.admin, single);
        await config(B.admin, dual);
        await config(A.staff, single, 403);
        await call(A.kitchen, 'print-jobs/history', 'GET', undefined, 403);
        await call(A.admin, 'print-jobs/test-print', 'POST', { target: 'all', config: single }, 409);
        async function sale(f, requestId = randomUUID()) {
          const body = {
            requestId,
            orderType: 'TAKEAWAY',
            paymentMethod: 'UPI',
            transactionReference: 'REF',
            discount: 4,
            items: [{ menuItemId: f.item, quantity: 2, specialInstructions: 'No salt' }],
          };
          return call(f.staff, 'orders/counter', 'POST', body, 201);
        }
        const id = randomUUID();
        const [a, replay] = await Promise.all([sale(A, id), sale(A, id)]);
        assert.equal(a.id, replay.id);
        assert.equal(await db.payment.count({ where: { order_id: id } }), 1);
        assert.equal(await db.printJob.count({ where: { order_id: id, status: 'PENDING' } }), 2);
        const b = await sale(B);
        assert.deepEqual(a.manualPrintDocuments, []);
        assert.deepEqual(replay.manualPrintDocuments, []);
        startAgent(branchB);
        const jobs = (order_id) =>
          db.printJob.findMany({ where: { order_id }, orderBy: { created_at: 'asc' } });
        await until(
          async () => (await jobs(b.id)).some((j) => j.status === 'SUBMITTED'),
          'branch B kitchen TCP',
        );
        assert.equal(
          (await jobs(id)).every((j) => j.status === 'PENDING'),
          true,
        );
        await until(() => slips.length === 1, 'TCP data');
        assert.match(slips[0].toString(), /BRAVO/);
        assert.doesNotMatch(slips[0].toString(), /ALPHA|Payment:/);
        assert.ok(slips[0].subarray(-4).equals(Buffer.from([29, 86, 65, 0])));
        const companyHistory=await call(A.owner,'print-jobs/history?branchId=all');
        assert.deepEqual(new Set(companyHistory.map(j=>j.order.id)),new Set([id,b.id]));
        await call(outsider.owner,'print-jobs/history?branchId='+branchB,'GET',undefined,403);
        let agentA = startAgent(branchA);
        async function state(id, status) {
          return until(async () => {
            const rows = await jobs(id);
            return rows.length && rows.every((j) => j.status === status) && rows;
          }, status);
        }
        await state(id, 'SIMULATED');
        assert.match(agentA.logs, /Alpha/);
        assert.match(agentA.logs, /Payment: UPI/);
        assert.deepEqual(
          (await call(B.staff, 'print-jobs/history')).map((j) => j.order.id),
          [b.id, b.id],
        );
        const tested = await call(A.admin, 'print-jobs/test-print', 'POST', {
          target: 'all',
          config: single,
        });
        assert.match(tested.message, /simulated on agent/);
        const probe = await call(B.admin, 'print-jobs/probe', 'POST', { config: dual });
        assert.match(probe.message, /TCP connection accepted/);
        const item = await db.orderItem.findFirst({ where: { order_id: b.id } });
        await db.orderItem.update({
          where: { id: item.id },
          data: { quantity: 3, special_instructions: 'Extra hot' },
        });
        await until(() => slips.length === 2, 'delta');
        assert.match(slips[1].toString(), /REPLACE/);
        assert.match(slips[1].toString(), /Extra hot/);
        await db.orderItem.delete({ where: { id: item.id } });
        await until(() => slips.length === 3, 'removal');
        assert.match(slips[2].toString(), /REMOVE/);
        await db.orderItem.create({
          data: {
            order_id: b.id,
            menu_item_id: B.item,
            item_name_snapshot: 'Side',
            unit_price_snapshot: 5,
            line_total: 5,
            quantity: 1,
          },
        });
        await until(() => slips.length === 4, 'added item');
        assert.match(slips[3].toString(), /ADD SIDE/);
        await db.order.update({ where: { id: b.id }, data: { special_instructions: 'Deliver together' } });
        await until(() => slips.length === 5, 'order note');
        assert.match(slips[4].toString(), /Deliver together/);
        await call(B.staff, 'orders/' + b.id + '/cancel', 'POST', { reason: 'Customer cancelled' });
        await until(() => slips.length === 6, 'cancellation');
        assert.match(slips[5].toString(), /CANCEL ORDER/);
        assert.doesNotMatch(slips[5].toString(), /ADD SIDE/);
        await call(B.staff, 'print-jobs', 'POST', { orderId: a.id, documentType: 'KOT' }, 404);
        const qr = await db.order.create({
          data: {
            business_id: branchA,
            order_number: 'QR-TEST',
            source: 'QR',
            order_type: 'DINE_IN',
            subtotal: 100,
            tax_amount: 5,
            total_amount: 105,
            payment_method: 'CASH',
            items: {
              create: {
                menu_item_id: A.item,
                item_name_snapshot: 'QR soup',
                unit_price_snapshot: 100,
                line_total: 100,
                quantity: 1,
              },
            },
          },
        });
        await call(A.staff, 'mobile-orders/' + qr.id + '/confirm-payment', 'POST', { paymentMethod: 'CASH' });
        await state(qr.id, 'SIMULATED');
        assert.equal((await jobs(qr.id)).length, 2);
        await call(A.staff, 'mobile-orders/' + qr.id + '/issue-token', 'POST', {});
        assert.equal((await jobs(qr.id)).length, 2);
        const prepaid = await db.order.create({
          data: {
            business_id: branchA,
            order_number: 'QR-PAID',
            source: 'QR',
            order_type: 'TAKEAWAY',
            token_number: '77',
            subtotal: 50,
            tax_amount: 0,
            total_amount: 50,
            payment_method: 'UPI',
            payment_status: 'PAID',
          },
        });
        await call(A.staff, 'mobile-orders/' + prepaid.id + '/print-kot', 'POST', {});
        assert.equal((await state(prepaid.id, 'SIMULATED'))[0].payload.tokenNo, '77');
        await config(A.admin, { ...single, autoPrintKOT: false, autoPrintReceipt: false });
        const preference = 'mobile-orders/prepaid-kot-setting';
        assert.equal((await call(A.admin, preference)).enabled, false);
        await call(A.staff, preference, 'PUT', {enabled:true}, 403);
        await call(A.staff, preference, 'GET', undefined, 403);
        await call(A.owner, preference, 'PUT', {enabled:true}, 403);
        await call(A.admin, preference, 'PUT', {enabled:true});
        assert.equal((await call(B.admin, preference)).enabled, false);
        const table = await db.table.create({data:{business_id:branchA,table_name:'Table 7',qr_token:randomUUID()}});
        async function onlinePayment(tableId, automatic) {
          const transaction = randomUUID();
          const order = await db.order.create({data:{
            business_id:branchA, order_number:randomUUID(),source:'QR',order_type:tableId ? 'DINE_IN' : 'TAKEAWAY',
            table_id:tableId,subtotal:50,tax_amount:0,total_amount:50,
            items:{create:{item_name_snapshot:'Soup',quantity:1,unit_price_snapshot:50,line_total:50}},
            payments:{create:{payment_method:'PHONEPE',amount:50,phonepe_merchant_transaction_id:transaction}}
          }});
          const callback = (state) => call(A.staff,'payments/sandbox/simulate','POST',{
            data:{state,amount:5000,merchantTransactionId:transaction,transactionId:transaction}
          });
          await callback('PENDING');
          assert.equal((await jobs(order.id)).length,0);
          await Promise.all([callback('COMPLETED'),callback('COMPLETED')]);
          const paid = await db.order.findUniqueOrThrow({where:{id:order.id}});
          assert.ok(paid.token_number);
          if (automatic) await state(order.id,'SIMULATED');
          else assert.equal((await jobs(order.id)).length,0);
          // Two staff actions, including a stale Ready tab, must preserve the paid token.
          await Promise.all([1,2].map(()=>call(A.staff,'mobile-orders/'+order.id+'/print-kot','POST',{})));
          const tickets=await state(order.id,'SIMULATED');
          assert.deepEqual(tickets.map(job=>job.document_type),['KOT']);
          assert.equal(tickets[0].payload.tokenNo,paid.token_number);
          if (tableId) assert.equal(tickets[0].payload.tableNo,'Table 7');
        }
        await onlinePayment(null,true);
        await onlinePayment(table.id,true);
        await call(A.admin, preference, 'PUT', {enabled:false});
        await onlinePayment(null,false);
        const manual = await sale(A);
        assert.deepEqual(manual.manualPrintDocuments, ['CUSTOMER_RECEIPT', 'KOT']);
        assert.equal((await jobs(manual.id)).length, 0);
        const queue = () =>
          call(A.staff, 'print-jobs', 'POST', { orderId: manual.id, documentType: 'CUSTOMER_RECEIPT' }, 201);
        await Promise.all([queue(), queue()]);
        await state(manual.id, 'SIMULATED');
        assert.equal((await jobs(manual.id)).length, 1);
        await stop(agentA);
        agentA = startAgent(branchA, 'offline');
        const reprint = () =>
          call(A.staff, 'print-jobs/orders/' + manual.id + '/reprint', 'POST', {
            documentType: 'CUSTOMER_RECEIPT',
          });
        await reprint();
        const failed = await until(
          async () => (await jobs(manual.id)).find((j) => j.status === 'FAILED'),
          'safe failure',
        );
        assert.equal(failed.payload.isReprint, true);
        assert.equal(failed.payload.orderNumber, (await jobs(manual.id))[0].payload.orderNumber);
        assert.match(failed.failure_reason, /disconnected/);
        await stop(agentA);
        agentA = startAgent(branchA, 'unknown');
        const retry = (checkedPaper, status) =>
          call(A.staff, 'print-jobs/' + failed.id + '/retry', 'POST', { checkedPaper }, status);
        await retry(false);
        await until(
          async () => (await jobs(manual.id)).some((j) => j.status === 'UNKNOWN'),
          'unknown delivery',
        );
        await retry(false, 404);
        await stop(agentA);
        agentA = startAgent(branchA);
        await retry(true);
        await state(manual.id, 'SIMULATED');
        assert.equal((await jobs(manual.id))[1].attempt_count, 3);
        await stop(agentA);
        await db.printJob.update({
          where: { id: failed.id },
          data: { status: 'PRINTING', updated_at: new Date(Date.now() - 130000) },
        });
        startAgent(branchA);
        await until(
          async () => (await jobs(manual.id)).some((j) => j.status === 'UNKNOWN'),
          'lost acknowledgement recovery',
        );
        assert.equal((await jobs(manual.id))[1].attempt_count, 3);
        await call(A.staff, 'print-jobs/' + failed.id + '/confirm-paper', 'POST', { checkedPaper: true });
        assert.equal((await jobs(manual.id))[1].status, 'PRINTED');
        for (const disabled of ['autoPrintKOT', 'autoPrintReceipt']) {
          await config(A.admin, { ...single, [disabled]: false });
          const order = await sale(A);
          assert.deepEqual(order.manualPrintDocuments, [
            disabled === 'autoPrintKOT' ? 'KOT' : 'CUSTOMER_RECEIPT',
          ]);
          const original = await state(order.id, 'SIMULATED');
          assert.equal(original.length, 1);
          await call(
            A.staff,
            'print-jobs',
            'POST',
            { orderId: order.id, documentType: order.manualPrintDocuments[0] },
            201,
          );
          assert.equal((await state(order.id, 'SIMULATED')).length, 2);
        }
        // One TCP printer must receive the customer token followed immediately by the kitchen ticket.
        await config(B.admin, { setupMode: 'single', counterPrinter: dual.kitchenPrinter });
        const singleOrder = await sale(B);
        await state(singleOrder.id, 'SUBMITTED');
        await until(() => slips.length === 8, 'two consecutive TCP documents');
        assert.match(slips[6].toString(), /Payment: UPI/);
        assert.match(slips[7].toString(), /KITCHEN ORDER TICKET/);
        assert.doesNotMatch(slips[7].toString(), /Payment:/);
      } catch (error) {
        for (const child of children) if (child.logs) t.diagnostic(child.logs.slice(-1800));
        throw error;
      } finally {
        await Promise.all(children.map(stop));
        await db.$disconnect();
        if (sink.listening) await new Promise((r) => sink.close(r));
        await pg.stop();
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
