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
      // Exercise the same headquarters ID used by prisma/seed.ts.
      const branchA = '00000000-0000-0000-0000-000000000001',
        branchB = randomUUID(),
        tokens = { [branchA]: secret(), [branchB]: secret() };
      const env = {
        ...process.env,
        DATABASE_URL: url,
        DIRECT_URL: url,
        PORT: String(apiPort),
        NODE_ENV: 'test',
        PHONEPE_ENV: 'UAT',
        PHONEPE_LAN_SANDBOX: 'true',
        PRINT_AGENT_TRANSPORT: transport,
        AGENT_TRANSPORT: transport,
        JWT_SECRET: secret(),
        PRINT_AGENT_TOKENS: JSON.stringify(tokens),
        VERCEL: '',
        LOG_LEVEL: 'error',
        SUPABASE_URL: '',
        SUPABASE_SERVICE_ROLE_KEY: '',
      };
      const photoObjects = new Map();
      const storage = require('node:http').createServer(async (req,res) => {
        const object = '/storage/v1/object/';
        if (req.method === 'POST' && req.url.startsWith(object + 'menu-photos/') &&
            req.headers.authorization === 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY) {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          photoObjects.set(req.url.slice(object.length),Buffer.concat(chunks));
          res.setHeader('Content-Type','application/json');
          return res.end(JSON.stringify({Key:req.url.slice(object.length)}));
        }
        const bytes = photoObjects.get(req.url.slice((object + 'public/').length));
        if (req.method === 'GET' && bytes) {
          res.setHeader('Content-Type','image/png');
          return res.end(bytes);
        }
        res.writeHead(404).end();
      });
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
        storage.listen(0,'127.0.0.1');
        await once(storage,'listening');
        env.SUPABASE_URL = 'http://127.0.0.1:' + storage.address().port;
        env.SUPABASE_SERVICE_ROLE_KEY = secret();
        await pg.initialise();
        await pg.start();
        const prisma = (args) =>
          execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), ...args], {
            env,
            cwd: root,
            stdio: 'pipe',
          });
        prisma(['db', 'push', '--skip-generate']);
        prisma(['db','execute','--schema','prisma/schema.prisma','--file','prisma/staff-limit.sql']);
        prisma(['db','execute','--schema','prisma/schema.prisma','--file','prisma/table-limit.sql']);
        prisma(['db','execute','--schema','prisma/schema.prisma','--file','prisma/table-categories.sql']);
        prisma(['db', 'execute', '--schema', 'prisma/schema.prisma', '--file', 'prisma/print-delivery.sql']);
        prisma(['db','execute','--schema','prisma/schema.prisma','--file','prisma/postpaid.sql']);
        await db.$executeRawUnsafe('ALTER TABLE orders DROP COLUMN settled_bill_id');
        prisma(['db','execute','--schema','prisma/schema.prisma','--file','prisma/table-billing.sql']);
        await db.$executeRawUnsafe('CREATE ROLE anon');
        await db.$executeRawUnsafe('CREATE ROLE authenticated');
        await db.$executeRawUnsafe('GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated');
        prisma(['db','execute','--schema','prisma/schema.prisma','--file','prisma/supabase-browser-access.sql']);
        const exposed = await db.$queryRaw`SELECT c.relname FROM pg_class c
          JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relkind='r'
          AND (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            OR has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))`;
        assert.deepEqual(exposed, []);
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
        async function fixtureSession(user) {
          const sid = randomUUID();
          await db.staffSession.create({data: {id: sid, user_id: user.id, expires_at: new Date(Date.now() + 300000)}});
          return jwt.sign({sid, userId: user.id, accountVersion: user.updated_at.getTime()}, env.JWT_SECRET, {expiresIn: '5m'});
        }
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
            return fixtureSession(u);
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
          const payload = r.status === 204 ? {} : await r.json();
          assert.equal(r.status, status, method + ' ' + route + ' ' + JSON.stringify(payload));
          return payload.data;
        }
        const A = await fixture(branchA, 'Alpha'),
          B = await fixture(branchB, 'Bravo');
        const credentials = {email: randomUUID() + '@example.test', password: 'Supervisor-test-123'};
        await call(A.admin,'users','POST',{...credentials,password:'tiny',name:'Staff',role:'CASHIER'},400);
        const supervisor = await call(A.admin, 'users', 'POST', {...credentials, name:'Shift lead', role:'SUPERVISOR'}, 201);
        assert.equal(supervisor.role, 'SUPERVISOR');
        await call(A.admin,'users/'+supervisor.id,'PUT',{password:'short'},400);
        A.supervisor = (await call(null, 'auth/login', 'POST', {...credentials,sessionTransport:'bearer'})).token;
        for (const path of ['mobile-orders', 'orders/kitchen', 'print-jobs/history']) await call(A.supervisor, path);
        for (const path of ['users', 'settings', 'tables/qr-directory']) await call(A.supervisor, path, 'GET', undefined, 403);
        await db.business.update({where:{id:branchB},data:{parent_business_id:branchA}});
        // Reserve the final seat under concurrent admin submissions, then reuse a disabled seat.
        const provider = await db.user.create({data:{business_id:branchA, role:'SAAS_OWNER',
          name:'Provider', email:randomUUID()+'@example.test', password_hash:'unused'}});
        const providerToken = await fixtureSession(provider);
        assert.equal((await call(B.owner,'super-admin/subscription?branchId='+branchB)).businessId,branchA);
        const overview = await call(A.owner,'super-admin/overview');
        assert.deepEqual(overview.branchComparison.map(b => b.branchId).sort(),[branchA,branchB].sort());
        const providerOverview = await call(providerToken,'saas-owner/overview');
        assert.equal(providerOverview.activeBusinesses,await db.business.count({where:{parent_business_id:null,is_saas_active:true}}));
        const headers = {'Content-Type':'application/json','X-Requested-With':'RestaurantPOS'};
        const login = body => fetch(apiUrl+'/api/auth/login',{method:'POST',headers,body:JSON.stringify(body)});
        const webLogin = await login(credentials);
        assert.equal(webLogin.status,200);
        assert.equal((await webLogin.json()).data.token,undefined);
        const cookie = webLogin.headers.get('set-cookie');
        assert.match(cookie,/HttpOnly/i);
        assert.match(cookie,/SameSite=Lax/i);
        assert.match(cookie,/Expires=/i);
        assert.match(webLogin.headers.get('cache-control'),/no-store/);
        const cookieHeader = {Cookie:cookie.split(';')[0]};
        const cookieCall = (path, method, extra = {}) => fetch(apiUrl+'/api/auth/'+path,{method,headers:{...cookieHeader,...extra}});
        assert.equal((await cookieCall('me','GET')).status,200);
        assert.equal((await cookieCall('activity','POST')).status,403);
        assert.equal((await cookieCall('activity','POST',headers)).status,204);
        assert.equal((await cookieCall('logout','POST')).status,403);
        assert.equal((await cookieCall('logout','POST',headers)).status,200);
        assert.equal((await cookieCall('me','GET')).status,401);
        const password = 'Privileged test passphrase';
        const passwordHash = await require('bcryptjs').hash(password, 10);
        for (const role of ['ADMIN', 'SUPER_ADMIN', 'SAAS_OWNER']) {
          const account = await db.user.create({data:{
            business_id:branchA, name:role, email:randomUUID()+'@example.test', role, password_hash:passwordHash
          }});
          const response = await login({email:account.email,password,sessionTransport:'bearer'});
          assert.equal(response.status,200);
          const {token,user} = (await response.json()).data;
          assert.equal(user.role,role);
          await call(token,'auth/me');
          await db.staffSession.update({where:{id:jwt.decode(token).sid},data:{last_activity:new Date(Date.now()-31*60000)}});
          await call(token,'auth/me','GET',undefined,401);
          await db.user.delete({where:{id:account.id}});
        }
        // Simulate a second API instance changing the authorization state.
        const tempUser = await db.user.create({data:{
          business_id:branchB, name:'Shift supervisor', role:'SUPERVISOR',
          email:randomUUID()+'@example.test', password_hash:passwordHash
        }});
        const tempSession = await fixtureSession(tempUser);
        await call(tempSession,'auth/me');
        await db.business.update({where:{id:branchA},data:{is_saas_active:false}});
        await call(tempSession,'auth/me','GET',undefined,403);
        await db.business.update({where:{id:branchA},data:{is_saas_active:true}});
        await call(tempSession,'auth/me');
        await db.user.update({where:{id:tempUser.id},data:{role:'CASHIER'}});
        await call(tempSession,'auth/me','GET',undefined,401);
        await db.user.delete({where:{id:tempUser.id}});
        const limitRoute = 'saas-owner/businesses/'+branchA+'/branches/'+branchB+'/staff-limit';
        const tableLimitRoute = limitRoute.replace('/staff-limit','/limits');
        const capTables = maxTables => call(providerToken,tableLimitRoute,'PUT',{maxTables});
        assert.equal((await call(B.admin,'tables/qr-directory')).maxTables,null);
        await call(B.admin,tableLimitRoute,'PUT',{maxTables:3},403);
        await call(providerToken,tableLimitRoute,'PUT',{maxTables:-1},400);
        await capTables(1);
        const attempts = await Promise.all(['Patio','Hall'].map(tableName => fetch(apiUrl+'/api/tables',{
          method:'POST',headers:{Authorization:'Bearer '+B.admin,'Content-Type':'application/json'},
          body:JSON.stringify({tableName})
        })));
        assert.deepEqual(attempts.map(r=>r.status).sort(),[201,409]);
        assert.match((await attempts.find(r=>r.status===409).json()).message,/Table limit reached/);
        const createdTable = (await attempts.find(r=>r.status===201).json()).data;
        await db.business.update({where:{id:branchA},data:{is_saas_active:false}});
        assert.equal((await call(null,'public/table/'+createdTable.qrToken)).is_suspended,true);
        assert.equal((await call(null,'public/menu?qrToken='+createdTable.qrToken)).is_suspended,true);
        await call(null,'public/orders','POST',{qrToken:createdTable.qrToken},403);
        await db.business.update({where:{id:branchA},data:{is_saas_active:true}});
        assert.equal((await call(null,'public/table/'+createdTable.qrToken)).is_suspended,false);
        assert.equal((await call(A.admin,'tables/qr-directory')).maxTables,null);
        assert.equal((await capTables(0)).tableCount,1);
        await call(B.admin,'tables/'+createdTable.id,'PUT',{tableName:'Patio renamed',isActive:false});
        await call(B.admin,'tables','POST',{tableName:'Overflow'},409);
        await db.business.update({where:{id:branchB},data:{billing_mode:'POSTPAID'}});
        await call(B.admin,'tables/qr-payment','PATCH',{field:'online_upi',enabled:false},409);
        assert.equal((await call(B.admin,'tables/qr-directory')).maxTables,0);
        await capTables(1);
        await call(B.admin,'tables','POST',{tableName:'Overflow'},409);
        await call(B.admin,'tables/'+createdTable.id,'DELETE');
        const replacement = await call(B.admin,'tables','POST',{tableName:'Replacement'},201);
        await call(B.admin,'tables/'+replacement.id,'DELETE');
        await capTables(null);
        await db.business.update({where:{id:branchB},data:{billing_mode:'PREPAID'}});
        const headquartersLimit = 'saas-owner/businesses/'+branchA+'/branches/'+branchA+'/staff-limit';
        await call(providerToken,headquartersLimit,'PUT',{maxStaff:5});
        assert.equal((await call(A.admin,'users/staff-limit')).maxStaff,5);
        await call(providerToken,headquartersLimit,'PUT',{maxStaff:null});
        await call(providerToken,headquartersLimit.replace('/branches/'+branchA,'/branches/invalid'),'PUT',{maxStaff:5},400);
        await call(A.owner,limitRoute,'PUT',{maxStaff:4},403);
        await call(providerToken,limitRoute,'PUT',{maxStaff:2},400);
        const allowance = await call(providerToken,limitRoute,'PUT',{maxStaff:4});
        assert.equal(allowance.staffCount,3);
        assert.equal((await call(B.admin,'users/staff-limit')).maxStaff,4);
        assert.equal((await call(A.admin,'users/staff-limit')).maxStaff,null);
        const createStaff = () => ({name:'Counter staff',role:'CASHIER',password:'Shift counter test passphrase',email:randomUUID()+'@example.test'});
        const requests = await Promise.all([1,2].map(()=>fetch(apiUrl+'/api/users',{method:'POST',
          headers:{Authorization:'Bearer '+B.admin,'Content-Type':'application/json'},body:JSON.stringify(createStaff())})));
        assert.deepEqual(requests.map(r=>r.status).sort(),[201,409]);
        const full = await requests.find(r=>r.status===409).json();
        assert.match(full.message,/Contact your Super Admin/);
        const added = (await requests.find(r=>r.status===201).json()).data;
        await call(B.admin,'users/'+added.id,'DELETE');
        await call(B.admin,'users','POST',createStaff(),201);
        await call(B.admin,'users/'+added.id,'PUT',{isActive:true},409);
        await call(providerToken,limitRoute,'PUT',{maxStaff:null});
        await call(B.admin,'users/'+added.id,'PUT',{isActive:true});
        const outsider=await fixture(randomUUID(),'Independent');
        const independent = await call(outsider.owner,'auth/me');
        const onboarded = await call(providerToken, 'saas-owner/businesses', 'POST', {
          name:'Test Bistro', adminName:'Owner', adminEmail:randomUUID()+'@example.test',
          adminPassword:'Blue orchard beyond seven valleys', maxBranches:1
        }, 201);
        const bistro = onboarded.business;
        assert.equal(bistro.name,'Test Bistro');
        assert.equal(await db.subscriptionPayment.count({where:{business_id:bistro.id}}),0);
        const pathForRoot = 'saas-owner/businesses/'+bistro.id;
        await call(providerToken,pathForRoot+'/branches','POST',{name:'Overflow'},409);
        assert.equal((await db.business.findUniqueOrThrow({where:{id:bistro.id}})).max_branches,1);
        const raised = await call(providerToken,pathForRoot+'/branch-limit','PUT',{maxBranches:2});
        assert.equal(raised.businessName,bistro.name);
        const provisionedBranch = await call(providerToken,pathForRoot+'/branches','POST',{name:'West'},201);
        assert.equal(provisionedBranch.branch.name,'West');
        const renewed = await call(providerToken,pathForRoot+'/renew-subscription','POST',{durationMonths:1,amount:350});
        assert.equal(renewed.business.name,bistro.name);
        assert.equal(await db.subscriptionPayment.count({where:{business_id:bistro.id}}),1);
        const quotaPath = 'saas-owner/businesses/'+independent.business_id+'/branch-limit';
        await call(providerToken,quotaPath,'PUT',{maxBranches:2});
        const provision = name => fetch(apiUrl+'/api/super-admin/branches',{method:'POST',
          headers:{'Content-Type':'application/json', Authorization:'Bearer '+outsider.owner},body:JSON.stringify({name})});
        const provisioned = await Promise.all(['North','South'].map(provision));
        assert.deepEqual(provisioned.map(r=>r.status).sort(),[201,403]);
        for (const route of ['settings', 'settings/custom', 'settings/printers', 'tables/qr-directory', 'public/network-info', 'reports/payment-summary']) {
          await call(A.staff, route, 'GET', undefined, 403);
          await call(A.kitchen, route, 'GET', undefined, 403);
          await call(A.admin, route);
        }
        await call(A.admin,'settings/custom','PUT',{printer_config:'{}'},400);
        await call(A.admin,'settings/custom','PUT',{qr_menu_mode:'other'},400);
        await call(A.staff, 'settings/order-services');
        await call(A.staff, 'tables');
        const category = await db.menuCategory.findFirstOrThrow({where:{business_id:branchA}});
        const customItem = await db.menuItem.create({data:{
          business_id:branchA, category_id:category.id, name:'Choose a size', price:60,
          modifier_groups:{create:{business_id:branchA,name:'Size',is_required:true,
            options:{create:{name:'Regular',additional_price:5}}}}
        },include:{modifier_groups:{include:{options:true}}}});
        await call(A.staff, 'orders/counter', 'POST', {items:[{menuItemId:customItem.id, quantity:1}]}, 400);
        assert.equal(await db.orderItem.count({where:{menu_item_id:customItem.id}}), 0);
        const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=', 'base64');
        const photoPayload = {image:'data:image/png;base64,' + png.toString('base64')};
        await call(A.staff,'menu/upload-image','POST',photoPayload,403);
        await call(A.admin,'menu/upload-image','POST',{image:'bm90LWFuLWltYWdl'},400);
        const upload = await fetch(apiUrl + '/api/menu/upload-image',{method:'POST',
          headers:{Authorization:'Bearer ' + A.admin,'Content-Type':'application/json'},body:JSON.stringify(photoPayload)});
        assert.equal(upload.status,200);
        const {url:photoUrl} = await upload.json();
        const objectPath = branchA + '/' + path.basename(photoUrl);
        assert.equal(photoUrl,env.SUPABASE_URL + '/storage/v1/object/public/menu-photos/' + objectPath);
        assert.deepEqual(photoObjects.get('menu-photos/' + objectPath), png);
        assert.equal(await db.menuPhoto.count(),0);
        const image = await fetch(photoUrl);
        assert.equal(image.headers.get('content-type'),'image/png');
        assert.deepEqual(Buffer.from(await image.arrayBuffer()),png);
        const positions = { orders: [{ id: A.item, pos_display_order: 1 }] };
        await call(A.staff,'menu/items/pos-order?response=minimal','PUT',positions,403);
        await call(A.admin,'menu/items/pos-order?response=minimal','PUT',positions,204);
        assert.equal((await db.menuItem.findUniqueOrThrow({where:{id:A.item}})).pos_display_order,1);
        assert.equal((await call(A.admin,'menu/items/pos-order','PUT',positions))[0].posDisplayOrder,1);
        const menuItem = await db.menuItem.update({where:{id:A.item},data:{is_starred:true}});
        const qrGroups = [
          {scope:menuItem.category_id,orders:[{id:A.item,position:1}]},
          {scope:'featured',orders:[{id:A.item,position:1}]}
        ];
        await call(A.admin,'menu/items/qr-order','PUT',{groups:qrGroups},204);
        const ranked = await db.menuItem.findUniqueOrThrow({where:{id:A.item}});
        assert.equal(ranked.display_order,1);
        assert.equal(ranked.starred_order,1);
        await call(A.admin,'menu/items/qr-order','PUT',{groups:[
          {scope:menuItem.category_id,orders:[{id:A.item,position:0}]},
          {scope:'featured',orders:[{id:B.item,position:1}]}
        ]},404);
        assert.equal((await db.menuItem.findUniqueOrThrow({where:{id:A.item}})).display_order,1);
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
        // Simulate prior-day tickets still active at the first sale after reset.
        const independentId = independent.business_id;
        await db.business.update({where:{id:independentId},data:{token_prefix:'T-',token_reset_time:'05:00'}});
        for (const [n,status] of ['PREPARING','READY','CONFIRMED','COMPLETED'].entries()) {
          await db.order.create({data:{business_id:independentId,order_number:randomUUID(),
            token_number:'T-00'+(n+1),order_status:status,payment_status:'PAID',source:'POS',
            order_type:'TAKEAWAY',subtotal:12,tax_amount:0,total_amount:12,
            created_at:new Date(Date.now()-86400000)}});
        }
        const sales = await Promise.all([sale(outsider),sale(outsider)]);
        assert.deepEqual(sales.map(s=>s.tokenNumber).sort(),['T-004','T-005']);
        // Use a real QR modifier selection and confirm at the counter.
        const tea = await db.menuItem.update({where:{id:outsider.item},data:{
          price:12, modifier_groups:{create:{business_id:independentId,name:'Size',is_required:true,
            options:{create:{name:'Large',additional_price:5}}}}
        },include:{modifier_groups:{include:{options:true}}}});
        const size = tea.modifier_groups[0];
        const qrBusiness = await db.business.update({where:{id:independentId},data:{
          operating_hours:{enabled:false,openTime:'00:00'}
        }});
        const qrCart = {
          qrToken:qrBusiness.unified_qr_token, orderType:'TAKEAWAY', paymentOption:'pay_at_counter',
          items:[{menuItemId:tea.id,quantity:1,customizations:[{modifierGroupId:size.id,optionId:size.options[0].id}]}]
        };
        const tableQr = await call(outsider.admin,'tables','POST',{tableName:'Pickup'},201);
        const toggle = (field,enabled) => call(outsider.admin,'tables/qr-payment','PATCH',{field,enabled},204);
        const defaults = {online_upi:true,pay_at_counter:true};
        assert.deepEqual((await call(outsider.admin,'tables/qr-directory')).paymentMethods,defaults);
        await call(outsider.staff,'tables/qr-payment','PATCH',{field:'online_upi',enabled:false},403);
        await call(outsider.admin,'tables/qr-payment','PATCH',{field:'invalid',enabled:false},400);
        await call(outsider.admin,'settings/custom','PUT',{qr_online_upi_enabled:'false'},400);
        await toggle('online_upi',false);
        for (const token of [qrCart.qrToken,tableQr.qrToken]) {
          assert.deepEqual((await call(null,'public/table/'+token)).paymentMethods,{...defaults,online_upi:false});
          await call(null,'public/orders','POST',{...qrCart,qrToken:token,paymentOption:'online_upi'},409);
        }
        assert.deepEqual((await call(A.admin,'tables/qr-directory')).paymentMethods,defaults);
        const {order:customized} = await call(null,'public/orders','POST',qrCart,201);
        await call(null,'payments/initiate','POST',{orderId:customized.id},409);
        await toggle('pay_at_counter',false);
        const countBefore = await db.order.count({where:{business_id:independentId}});
        await call(null,'public/orders','POST',qrCart,409);
        await call(null,'public/orders','POST',{...qrCart,paymentOption:undefined,payment_method:'UPI'},409);
        assert.equal(await db.order.count({where:{business_id:independentId}}),countBefore);
        // Pending orders can still be collected by staff, even with both switches off.
        await call(outsider.staff,'mobile-orders/'+customized.id+'/confirm-payment','POST',{paymentMethod:'CASH'});
        await toggle('online_upi',true);
        const online = await call(null,'public/orders','POST',{...qrCart,qrToken:tableQr.qrToken,paymentOption:'online_upi'},201);
        assert.ok(online.paymentUrl);
        await call(null,'public/orders/'+online.order.id+'/switch-to-counter','POST',{},409);
        await toggle('pay_at_counter',true);
        await call(null,'public/orders/'+online.order.id+'/switch-to-counter','POST',{});
        assert.deepEqual((await call(outsider.admin,'tables/qr-directory')).paymentMethods,defaults);
        for (const response of [
          await call(outsider.admin,'orders/'+customized.id),
          (await call(outsider.kitchen,'orders/kitchen')).find(order=>order.id===customized.id)
        ]) {
          assert.equal(response.items[0].unitPrice,17);
          assert.equal(response.items[0].customizations[0].optionName,'Large');
          assert.equal(response.items[0].customization_snapshot[0].option_name,'Large');
        }
        const id = randomUUID();
        const [a, replay] = await Promise.all([sale(A, id), sale(A, id)]);
        assert.equal(a.id, replay.id);
        await call(A.staff,'orders/kitchen','GET',undefined,403);
        await call(A.staff,'orders/'+a.id+'/status','PATCH',{status:'PREPARING'},403);
        await call(A.staff,'orders/batch-status','PATCH',{orderIds:[a.id],status:'COMPLETED'},403);
        await call(A.kitchen,'mobile-orders','GET',undefined,403);
        await call(A.kitchen,'orders/counter','POST',{},403);
        assert.equal(await db.payment.count({ where: { order_id: id } }), 1);
        assert.equal(await db.printJob.count({ where: { order_id: id, status: 'PENDING' } }), 2);
        // The checkout fast path must capture the same original documents as a database reload.
        const {getReceiptData,getKOTData} = require('../dist/services/print.service');
        const originalJobs = await db.printJob.findMany({where:{order_id:id}});
        const receipt = await getReceiptData(id,false,db);
        const kot = await getKOTData(id,false,db);
        assert.deepEqual(originalJobs.find(j=>j.document_type==='CUSTOMER_RECEIPT').payload,receipt);
        assert.deepEqual(originalJobs.find(j=>j.document_type==='KOT').payload,{...kot,baseline:kot.items});
        const b = await sale(B);
        assert.deepEqual(a.manualPrintDocuments, []);
        assert.deepEqual(replay.manualPrintDocuments, []);
        const recent = await call(A.admin,'reports/recent-orders');
        assert.equal(recent.length,1);
        assert.equal(recent[0].id,a.id);
        assert.equal(recent[0].itemCount,1);
        const collections = await call(A.admin,'reports/payment-summary');
        assert.equal(collections.totalTransactions,1);
        assert.equal(collections.byMethod.UPI.totalAmount,recent[0].grandTotal);
        const comparison = await call(A.owner,'reports/branch-comparison?branchId='+branchB);
        const alpha = comparison.branches.find(row => row.id === branchA);
        assert.equal(alpha.grossRevenue,recent[0].grandTotal);
        assert.equal(alpha.todayUpiRevenue,recent[0].grandTotal);
        const past = await call(A.owner,'reports/branch-comparison?endDate=2000-01-01');
        assert.equal(past.totalCompanyOrders,0);
        assert.equal(past.branches.find(row => row.id === branchA).todayUpiRevenue,alpha.todayUpiRevenue);
        const monthly = () => call(A.admin, 'reports/monthly-collections');
        const localMonth = new Intl.DateTimeFormat('en-CA', {year:'numeric', month:'2-digit', timeZone:'Asia/Kolkata'}).formatToParts(new Date());
        const part = type => localMonth.find(p => p.type === type).value;
        const midnight = new Date(part('year') + '-' + part('month') + '-01T00:00:00+05:30');
        const updatePayment = data => db.payment.updateMany({where:{order_id:id}, data});
        const monthlyItems = () => call(A.admin, 'reports/monthly-top-items');
        await updatePayment({ verified_at: new Date(midnight.getTime()-1) });
        assert.deepEqual(await monthlyItems(), []);
        assert.deepEqual(await monthly(), { cardTotal:0, cashTotal:0, upiTotal:0 });
        await updatePayment({ verified_at: midnight, payment_method:'CASH' });
        assert.deepEqual(await monthly(), { cardTotal:0, cashTotal:recent[0].grandTotal, upiTotal:0 });
        const monthlyRanking = await monthlyItems();
        assert.deepEqual(monthlyRanking.map(row => [row.menuItemId, row.quantitySold]), [[A.item, 2]]);
        await updatePayment({ payment_method:'PHONEPE' });
        assert.deepEqual(await monthly(), { cardTotal:0, cashTotal:0, upiTotal:recent[0].grandTotal });
        await updatePayment({ verified_at: new Date(), payment_method:'UPI' });
        const dayStart = new Date(await db.$queryRaw`SELECT ((date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'UTC') AS start`.then(rows => rows[0].start));
        const today = () => call(A.admin, 'reports/today-collections');
        await updatePayment({verified_at:new Date(dayStart.getTime()-1)});
        assert.deepEqual(await today(), {cashTotal:0,upiTotal:0,cardTotal:0});
        await updatePayment({verified_at:dayStart,payment_method:'CARD'});
        assert.deepEqual(await today(), {cashTotal:0,upiTotal:0,cardTotal:recent[0].grandTotal});
        await updatePayment({verified_at:new Date(),payment_method:'UPI'});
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
        const collect = 'mobile-orders/' + qr.id + '/confirm-payment';
        await call(A.staff, collect, 'POST', {paymentMethod:'CASH',amountReceived:100}, 400);
        assert.equal(await db.payment.count({where:{order_id:qr.id}}), 0);
        await call(B.staff, collect, 'POST', {paymentMethod:'CASH',amountReceived:110}, 404);
        const paymentAttempts = await Promise.all([A.staff,A.admin].map(token => fetch(apiUrl+'/api/'+collect,{
          method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({paymentMethod:'CASH',amountReceived:110})
        })));
        assert.deepEqual(paymentAttempts.map(r => r.status).sort(),[200,409]);
        assert.equal(await db.payment.count({where:{order_id:qr.id}}),1);
        assert.equal(Number((await db.payment.findFirstOrThrow({where:{order_id:qr.id}})).amount),105);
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
            customer_name:"Asha",customer_phone:"9876543210",
            table_id:tableId,subtotal:50,tax_amount:0,total_amount:50,
            items:{create:{item_name_snapshot:'Soup',quantity:1,unit_price_snapshot:50,line_total:50}},
            payments:{create:{payment_method:'PHONEPE',amount:50,phonepe_merchant_transaction_id:transaction}}
          }});
          const callback = (state) => call(A.staff,'payments/sandbox/simulate','POST',{
            data:{state,amount:5000,merchantTransactionId:transaction,transactionId:transaction}
          });
          await callback('PENDING');
          const headers = {'Content-Type':'application/json','X-Forwarded-For':'192.168.1.15',Origin:'http://192.168.1.10:3000'};
          const checkout = await fetch(apiUrl+'/api/payments/'+transaction+'/status',{headers});
          assert.equal((await checkout.json()).data.simulationEnabled,true);
          const simulate = async (code, mtid = transaction) => {
            const res = await fetch(apiUrl+'/api/payments/sandbox/simulate',{method:'POST',headers,
              body:JSON.stringify({code,amount:5000,merchantTransactionId:mtid,transactionId:mtid})});
            assert.equal(res.status,200);
            return res.json();
          };
          assert.equal((await simulate('PAYMENT_ERROR')).paymentStatus,'FAILED');
          assert.equal((await db.order.findUniqueOrThrow({where:{id:order.id}})).token_number,null);
          assert.equal((await jobs(order.id)).length,0);
          const retry = await call(A.staff,'payments/initiate','POST',{orderId:order.id});
          assert.notEqual(retry.merchantTransactionId, transaction);
          assert.equal(retry.checksum, undefined);
          assert.equal(retry.payloadBase64, undefined);
          assert.ok(retry.redirectUrl);
          await Promise.all([1,2].map(() => simulate('PAYMENT_SUCCESS', retry.merchantTransactionId)));
          const paid = await db.order.findUniqueOrThrow({where:{id:order.id}});
          assert.ok(paid.token_number);
          if (automatic) await state(order.id,'SIMULATED');
          else assert.equal((await jobs(order.id)).length,0);
          if (!automatic) {
            const ready = await call(A.staff, 'mobile-orders?filter=ready_for_token');
            assert.equal(ready.find(ticket => ticket.id === order.id)?.customer_name, 'Asha');
            const confirmedList = () => call(A.staff, 'mobile-orders?filter=confirmed&refresh=true');
            assert.ok((await confirmedList()).some(ticket => ticket.id === prepaid.id));
            await call(B.staff, 'mobile-orders/confirmed/clear', 'POST', {});
            assert.ok((await confirmedList()).some(ticket => ticket.id === prepaid.id));
            await call(A.staff, 'mobile-orders/confirmed/clear', 'POST', {});
            assert.deepEqual(await confirmedList(), []);
            assert.ok((await call(A.staff, 'orders')).some(ticket => ticket.id === prepaid.id));
            assert.ok((await call(A.staff, 'mobile-orders?filter=ready_for_token')).some(ticket => ticket.id === order.id));
          }
          const kitchen = await call(A.kitchen, 'orders/kitchen');
          assert.equal(kitchen.find(ticket => ticket.id === order.id)?.customer_phone, '9876543210');
          // Two staff actions, including a stale Ready tab, must preserve the paid token.
          await Promise.all([1,2].map(()=>call(A.staff,'mobile-orders/'+order.id+'/print-kot','POST',{})));
          const tickets=await state(order.id,'SIMULATED');
          assert.deepEqual(tickets.map(job=>job.document_type),['KOT']);
          assert.equal(tickets[0].payload.tokenNo,paid.token_number);
          assert.equal(tickets[0].payload.customerName, "Asha");
          assert.equal(tickets[0].payload.customerPhone, "9876543210");
          if (!automatic) assert.ok((await call(A.staff, 'mobile-orders?filter=confirmed&refresh=true')).some(ticket => ticket.id === order.id));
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
        await require('./postpaid.cjs')({apiUrl,call,db,A,B,branchA,branchB,table});
      } catch (error) {
        for (const child of children) if (child.logs) t.diagnostic(child.logs.slice(-1800));
        throw error;
      } finally {
        await Promise.all(children.map(stop));
        await db.$disconnect();
        if (storage.listening) await new Promise(r => storage.close(r));
        if (sink.listening) await new Promise((r) => sink.close(r));
        await pg.stop();
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
