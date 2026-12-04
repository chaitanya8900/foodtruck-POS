const assert = require('node:assert/strict');

module.exports = async function verifyPostpaid({apiUrl,call, db, A, B, branchA, branchB, table}) {
  const mode = billingMode => ({billingMode});
  const settings = 'super-admin/branches/' + branchA;
  const root = await db.business.update({where:{id:branchA},data:{
    max_branches:4, operating_hours:{enabled:false,openTime:'00:00'}
  }});
  assert.equal(root.billing_mode,'PREPAID');
  const setContact = (field, enabled, user = A.admin, status = 204) =>
    call(user, 'tables/online-contact', 'PATCH', { field, enabled }, status);
  const requirements = async token => (await call(A.staff, 'public/table/' + token)).onlineContact;
  assert.deepEqual(await requirements(table.qr_token), { name: false, phone: false });
  await setContact('name', true, A.staff, 403);
  const checkout = (data, status = 201) => call(A.staff, 'public/orders', 'POST', {
    qrToken: table.qr_token, orderType: 'DINE_IN', items: [{ menuItemId: A.item, quantity: 1 }],
    paymentOption: 'online_upi', ...data
  }, status);
  const menu = () => call(null,'public/menu?qrToken='+table.qr_token);
  assert.ok((await menu()).categories.length);
  await db.business.update({where:{id:branchA},data:{is_saas_active:false}});
  assert.equal((await menu()).is_suspended,true);
  await db.business.update({where:{id:branchA},data:{is_saas_active:true}});
  for (const [rate, qrToken] of [[12.5, table.qr_token], [0, root.unified_qr_token]]) {
    await call(A.admin, 'settings', 'PUT', { taxRate: rate });
    const info = await call(A.staff, 'public/table/' + qrToken);
    assert.equal(info.business.tax_rate, rate);
    const { order } = await checkout({ qrToken, paymentOption: 'pay_at_counter' });
    assert.equal(order.tax, Number(order.subtotal) * rate / 100);
    assert.equal(order.grandTotal, Number(order.subtotal) + order.tax);
  }
  await call(A.admin, 'settings', 'PUT', { taxRate: Number(root.tax_rate) });
  const privacyOrder = await checkout({});
  for (const action of ['switch-to-counter','cancel','cancel']) {
    const customerView = await call(null,'public/orders/'+privacyOrder.order.id+'/'+action,'POST',{});
    assert.equal(customerView.id,privacyOrder.order.id);
    assert.equal(customerView.payments,undefined);
    assert.equal(customerView.customer_phone,undefined);
    assert.deepEqual(customerView.printJobs,[]);
  }
  for (const [name, phone] of [[false, false], [true, false], [false, true], [true, true]]) {
    await setContact('name', name);
    await setContact('phone', phone);
    assert.deepEqual(await requirements(root.unified_qr_token), { name, phone });
    assert.deepEqual(await requirements(table.qr_token), { name, phone });
    if (name) await checkout({ customerName: '  ', customerPhone: '9876543210' }, 400);
    if (phone) await checkout({ customerName: 'Test', customerPhone: 'abc' }, 400);
    const { order, paymentUrl } = await checkout({ customerName: ' Test ', customerPhone: '9876543210' });
    assert.ok(paymentUrl);
    const saved = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    assert.equal(saved.customer_name, name ? 'Test' : null);
    assert.equal(saved.customer_phone, phone ? '9876543210' : null);
  }
  assert.deepEqual((await call(B.admin, 'tables/qr-directory')).onlineContact, { name: false, phone: false });
  const counterCheckout = await checkout({ paymentOption: 'pay_at_counter' });
  await call(A.staff, 'payments/initiate', 'POST', { orderId: counterCheckout.order.id }, 400);
  assert.equal(counterCheckout.order.customer_name, null);
  assert.equal(counterCheckout.order.customer_phone, null);
  const created = await call(A.owner,'super-admin/branches','POST',{name:'Postpaid branch',...mode('POSTPAID')},201);
  assert.equal(created.billing_mode,'POSTPAID');
  await call(A.admin,settings,'PUT',mode('POSTPAID'),403);
  await call(A.owner,settings,'PUT',{billPrefix:'Test-'},409);
  await call(A.owner,settings,'PUT',{...mode('POSTPAID'),billPrefix:'Sale-'});
  assert.equal((await call(A.admin,'settings')).billPrefix,'Sale-');
  assert.equal((await db.business.findUniqueOrThrow({where:{id:branchB}})).billing_mode,'PREPAID');
  const body = {qrToken:table.qr_token,orderType:'DINE_IN',billingMode:'POSTPAID',customerName:'Asha',
    customerPhone:'+91 98765 43210',items:[{menuItemId:A.item,quantity:2}]};
  const place = (data,status=201) => call(A.staff,'public/orders','POST',data,status);
  await place({...body,customerName:' '},400);
  await place({...body,customerName:undefined},400);
  await place({...body,customerPhone:'abc'},400);
  await place({...body,paymentOption:'online_upi'},400);
  await place({...body,billingMode:undefined},409);
  const counterInput = {items:body.items,orderType:'TAKEAWAY',billingMode:'POSTPAID',tableId:table.id};
  const counterTickets = () => call(A.staff,'mobile-orders/table-board/table/'+table.id+'/tickets?source=POS');
  const settleCounter = ids => call(A.staff,'mobile-orders/table-board/settle','POST',{
    source:'POS',tableId:table.id,ticketIds:ids,paymentMethod:'CASH'
  });
  await call(A.staff,'orders/counter','POST',{...counterInput,tableId:undefined},400);
  const monthTotals = () => call(A.admin, 'reports/monthly-collections');
  const unitsSold = async () => (await call(A.admin, 'reports/monthly-top-items'))
    .find(item => item.menuItemId === A.item)?.quantitySold ?? 0;
  const beforeUnits = await unitsSold();
  const beforeTable = await monthTotals();
  const counter = await call(A.supervisor,'orders/counter','POST',counterInput,201);
  await call(A.supervisor, 'mobile-orders/table-board/summary');
  await call(A.supervisor, 'orders/'+counter.id+'/status', 'PATCH', {status:'PREPARING'});
  const second = await call(A.staff,'orders/counter','POST',{...counterInput,orderType:'DINE_IN'},201);
  assert.equal(counter.tableSummary.count,1);
  assert.equal(second.tableSummary.count,2);
  assert.equal(second.tableSummary.awaitingKot,0);
  assert.equal(second.tableSummary.tableId,table.id);
  assert.deepEqual((await counterTickets()).map(t=>t.id),[counter.id, second.id]);
  const storedCounter = await db.order.findUniqueOrThrow({where:{id:counter.id},include:{payments:true,print_jobs:true}});
  assert.equal(storedCounter.table_id,table.id);
  assert.equal(storedCounter.payment_method,null);
  assert.equal(storedCounter.payments.length,0);
  assert.deepEqual(storedCounter.print_jobs.map(j=>j.document_type),['KOT']);
  assert.ok(!(await call(A.staff,'orders')).some(o=>o.id===counter.id));
  await call(A.owner,settings,'PUT',mode('PREPAID'),409);
  assert.deepEqual(await monthTotals(), beforeTable);
  assert.equal(await unitsSold(), beforeUnits);
  const firstBill = await settleCounter([counter.id,second.id]);
  assert.equal(firstBill.orderNumber,'Sale-001');
  assert.equal((await settleCounter([counter.id,second.id])).id,firstBill.id);
  assert.deepEqual(await counterTickets(),[]);
  const counterBill = await db.order.findUniqueOrThrow({where:{id:firstBill.id},include:{payments:true,print_jobs:true}});
  assert.equal(counterBill.source,'POS');
  assert.equal(counterBill.payments.length,1);
  assert.equal(await unitsSold(), beforeUnits + 4);
  assert.deepEqual(await monthTotals(), {
    cashTotal: Number((beforeTable.cashTotal + Number(counterBill.total_amount)).toFixed(2)),
    upiTotal: beforeTable.upiTotal
  });
  assert.equal(Number(counterBill.total_amount),2*Number(storedCounter.total_amount));
  assert.deepEqual(counterBill.print_jobs.map(j=>j.document_type),['CUSTOMER_RECEIPT']);
  assert.equal(counter.tokenNumber,null);
  assert.equal(counter.orderNumber ?? null,null);
  assert.equal(counter.billing_mode,'POSTPAID');
  await call(A.staff,'orders/kitchen','GET',undefined,403);
  await call(A.staff,'orders/'+counter.id+'/status','PATCH',{status:'PREPARING'},403);
  await call(A.staff,'orders/batch-status','PATCH',{orderIds:[counter.id],status:'COMPLETED'},403);
  await call(A.kitchen,'mobile-orders','GET',undefined,403);
  await call(A.kitchen,'orders/counter','POST',{},403);
  await call(A.admin,'settings','PUT',{billPrefix:'INV-',tokenResetTime:'00:30'});
  assert.equal((await call(A.admin,'settings')).tokenResetTime,'00:30');
  assert.equal((await call(A.admin,'settings')).nextBillNumber,undefined);
  const listed = (await call(A.owner,'super-admin/branches')).find(b=>b.id===branchA);
  assert.equal(listed.billPrefix,'INV-');
  assert.equal(listed.tokenPrefix,root.token_prefix);
  const { allocateBillNumber } = require('../dist/services/billNumber');
  const zone = await db.business.findUniqueOrThrow({where:{id:branchA},select:{timezone:true}});
  assert.equal(zone.timezone,'Asia/Kolkata');
  const allocateAt = iso => db.$transaction(tx => allocateBillNumber(tx,branchA,new Date(iso)));
  // Local midnight is still the previous service day. 00:30 starts the next one.
  assert.equal(await allocateAt('2040-07-10T18:29:00Z'),'INV-001');
  assert.equal(await allocateAt('2040-07-10T18:59:59Z'),'INV-002');
  assert.equal(await allocateAt('2040-07-10T19:00:00Z'),'INV-001');
  await call(A.admin,'settings','PUT',{tokenResetTime:'04:00'});
  assert.equal(counter.paymentStatus,'PENDING');
  const kitchen = () => call(A.kitchen,'orders/kitchen');
  const advance = (id,status) => call(A.kitchen,'orders/'+id+'/status','PATCH',{status});
  assert.ok((await kitchen()).some(t=>t.id===counter.id));
  for(const status of ['PREPARING','READY','COMPLETED']) assert.equal((await advance(counter.id,status)).orderStatus,status);
  assert.ok(!(await kitchen()).some(t=>t.id===counter.id));
  const occupied = async () => (await call(A.staff,'public/table/'+table.qr_token)).hasOpenTableOrder;
  assert.equal(await occupied(),false);
  await place({...body,orderType:undefined},409);
  const serviceType = async () => (await call(A.staff,'public/table/'+table.qr_token)).tableOrderType;
  assert.equal(await serviceType(),null);
  const daily = () => call(A.admin,'reports/daily-sales');
  const before = await daily();
  for (const orderType of ['DINE_IN','TAKEAWAY']) {
    await place({...body,qrToken:root.unified_qr_token,orderType,tableId:table.id},400);
  }
  {
    const qrToken = table.qr_token, orderType = 'DINE_IN';
    const checkout = {...body,qrToken,orderType,requestId:require('node:crypto').randomUUID()};
    const [{order}, retry] = await Promise.all([place(checkout),place(checkout)]);
    assert.equal(retry.order.id,order.id);
    const stored = await db.order.findUniqueOrThrow({where:{id:order.id},include:{payments:true,print_jobs:true}});
    assert.equal(stored.order_number,null);
    assert.equal(stored.token_number,null);
    assert.equal(stored.payment_status,'PENDING');
    assert.equal(stored.order_status,'CONFIRMED');
    assert.equal(stored.customer_phone,body.customerPhone);
    assert.equal(stored.table_id,table.id);
    assert.equal(stored.payments.length+stored.print_jobs.length,0);
    const pending = await call(A.staff,'mobile-orders?filter=pending_payment&refresh=true');
    assert.ok(!pending.some(o=>o.id===order.id));
    const status = await call(A.staff,'public/orders/'+order.id+'/status');
    assert.equal(status.billing_mode,'POSTPAID');
    assert.equal(status.customer_phone,undefined);
    await call(A.staff,'payments/initiate','POST',{orderId:order.id},404);
  }
  const pendingKots = async token => (await call(token,'mobile-orders/table-board/pending-kots')).count;
  assert.equal(await pendingKots(A.staff),1);
  assert.equal(await pendingKots(B.staff),0);
  const board = token => call(token,'mobile-orders/table-board');
  const close = (token,tableId,tickets,status=200) => call(token,'mobile-orders/table-board/settle','POST',
    {tableId,ticketIds:tickets.map(t=>t.id),paymentMethod:'UPI'},status);
  const initial = await board(A.staff);
  assert.ok(initial.tables.some(t=>t.id===table.id && t.table_name===table.table_name));
  const summary = token => call(token,'mobile-orders/table-board/summary');
  const tableDetails = token => call(token,'mobile-orders/table-board/table/'+table.id+'/tickets');
  const readTile = async () => (await summary(A.staff)).find(t=>t.tableId===table.id);
  assert.equal((await readTile()).awaitingKot,1);
  assert.equal((await readTile()).count,1);
  assert.deepEqual(await tableDetails(B.staff),[]);
  assert.ok(!(await summary(B.staff)).some(t=>t.tableId===table.id));
  assert.deepEqual(await tableDetails(A.staff),initial.tickets.filter(t=>t.table_id===table.id));
  const first = initial.tickets.find(t=>t.table_id===table.id);
  assert.ok(initial.tickets.every(t=>t.table_id));
  assert.ok(!(await board(B.staff)).tickets.some(t=>t.id===first.id));
  await call(A.kitchen,'mobile-orders/table-board','GET',undefined,403);
  assert.ok(!(await kitchen()).some(t=>t.id===first.id));
  const kot = 'mobile-orders/table-board/'+first.id+'/kot';
  await call(B.staff,kot,'POST',{},404);
  const [k1,k2] = await Promise.all([call(A.staff,kot,'POST',{}),call(A.staff,kot,'POST',{})]);
  assert.equal(k1.id,k2.id);
  assert.ok((await kitchen()).some(t=>t.id===first.id));
  assert.ok(!(await call(B.kitchen,'orders/kitchen')).some(t=>t.id===first.id));
  await advance(first.id,'PREPARING');
  assert.equal(await pendingKots(A.staff),0);
  assert.equal(await occupied(),true);
  await place({...body,customerPhone:'9876543211'},409);
  assert.equal(await serviceType(),'DINE_IN');
  const followup = await place({...body,customerName:undefined,customerPhone:'98765-43210',orderType:undefined,requestId:require('node:crypto').randomUUID()});
  const remove = (request,status=200,token=A.staff) => call(token,'mobile-orders/table-board/remove','POST',request,status);
  const single = ticketId => ({scope:'ticket',tableId:table.id,ticketId});
  const clear = ticketIds => ({scope:'table',tableId:table.id,ticketIds});
  await remove(single(first.id),409);
  await remove(clear([first.id,followup.order.id]),409);
  const extra = (await place({...body,requestId:require('node:crypto').randomUUID()})).order;
  await remove(single(extra.id),404,B.staff);
  await remove(single(extra.id));
  assert.equal((await board(A.staff)).tickets.length,2);
  assert.equal(await pendingKots(A.staff),1);
  assert.equal(followup.order.orderType,'DINE_IN');
  assert.equal(followup.order.customer_name,body.customerName);
  assert.equal((await daily()).allOrdersCount,before.allOrdersCount);
  await call(A.staff,'orders/'+first.id,'GET',undefined,404);
  assert.ok(!(await call(A.staff,'orders')).some(t=>t.id===first.id));
  await close(A.staff,table.id,[first],409);
  await close(B.staff,table.id,[first],404);
  await call(A.owner,settings,'PUT',mode('PREPAID'),409);
  const tickets = (await board(A.staff)).tickets.filter(t=>t.table_id===table.id);
  const occupiedTile = await readTile();
  assert.equal(occupiedTile.count,tickets.length);
  assert.equal(Number(occupiedTile.total),tickets.reduce((sum,t)=>sum+Number(t.total_amount),0));
  const [bill,replay] = await Promise.all([close(A.staff,table.id,tickets),close(A.staff,table.id,tickets)]);
  assert.equal(bill.id,replay.id);
  assert.ok((await kitchen()).some(t=>t.id===first.id && t.orderStatus==='PREPARING'));
  await advance(first.id,'READY');
  assert.equal((await call(A.kitchen,'orders/batch-status','PATCH',{orderIds:[first.id],status:'COMPLETED'})).count,1);
  assert.ok(!(await kitchen()).some(t=>t.id===first.id));
  assert.equal(await pendingKots(A.staff),0);
  const paid = await db.order.findUniqueOrThrow({where:{id:bill.id},include:{items:true,payments:true,print_jobs:true}});
  assert.equal(paid.order_number,'INV-002');
  assert.equal(paid.billing_mode,'POSTPAID');
  assert.equal(paid.payment_method,'UPI');
  assert.equal(paid.payments.length,1);
  assert.equal(Number(paid.total_amount),tickets.reduce((sum,t)=>sum+Number(t.total_amount),0));
  assert.equal(Number(paid.payments[0].amount),Number(paid.total_amount));
  assert.equal(paid.items.length,2);
  assert.equal(paid.print_jobs.length,1);
  assert.equal(paid.print_jobs[0].document_type,'CUSTOMER_RECEIPT');
  assert.equal(paid.print_jobs[0].payload.billingMode,'POSTPAID');
  assert.equal((await board(A.staff)).tickets.length,0);
  assert.equal((await daily()).allOrdersCount,before.allOrdersCount+1);
  assert.equal((await readTile()).count,0);
  assert.deepEqual(await tableDetails(A.staff),[]);
  const history = await call(A.staff,'orders');
  assert.ok(history.some(t=>t.id===bill.id));
  assert.ok(!history.some(t=>tickets.some(ticket=>ticket.id===t.id)));
  await call(A.staff,kot,'POST',{},404);
  assert.equal(await occupied(),false);
  assert.equal(await serviceType(),null);
  await place({...body,customerName:undefined},400);
  // Race two new customers for the next sitting on the same table.
  const attempts = await Promise.all(['9876543211','9876543212'].map(customerPhone=>
    fetch(apiUrl+'/api/public/orders',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...body,orderType:'TAKEAWAY',customerPhone,requestId:require('node:crypto').randomUUID()})})));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[201,409]);
  const fresh = (await attempts.find(r=>r.status===201).json()).data.order;
  assert.equal(await serviceType(),'TAKEAWAY');
  assert.equal((await close(A.staff,table.id,tickets)).id,bill.id);
  assert.deepEqual((await board(A.staff)).tickets.filter(t=>t.table_id===table.id).map(t=>t.id),[fresh.id]);
  const payment = {requestId:require('node:crypto').randomUUID(), ...counterInput};
  const [nextCounter,repeatCounter] = await Promise.all([
    call(A.staff,'orders/counter','POST',payment,201),
    call(A.staff,'orders/counter','POST',payment,201)
  ]);
  assert.equal(repeatCounter.id,nextCounter.id);
  const mixed = await tableDetails(A.staff);
  // The agent may advance delivery status between the two board reads.
  const ticketSummary = t => [t.id,t.source,t.total_amount,t.print_jobs.length];
  assert.deepEqual(mixed.map(ticketSummary),(await counterTickets()).map(ticketSummary));
  assert.deepEqual(mixed.map(t=>[t.id,t.source,t.print_jobs.length]),[[fresh.id,'QR',0],[nextCounter.id,'POS',1]]);
  assert.equal((await readTile()).awaitingKot,1);
  await close(A.staff,table.id,[fresh],409);
  await remove(clear([fresh.id,nextCounter.id]),409);
  await call(A.staff,'mobile-orders/table-board/'+fresh.id+'/kot','POST',{});
  assert.equal((await readTile()).awaitingKot,0);
  const preview = {tableId:table.id,ticketIds:mixed.map(t=>t.id),requestId:require('node:crypto').randomUUID()};
  const previewPath = 'mobile-orders/table-board/print-bill';
  await call(B.staff,previewPath,'POST',preview,404);
  await call(A.staff,previewPath,'POST',{...preview,ticketIds:[fresh.id]},409);
  const copies = await Promise.all([call(A.staff,previewPath,'POST',preview),call(A.staff,previewPath,'POST',preview)]);
  assert.equal(copies[0].id,copies[1].id);
  const unpaid = await db.printJob.findUniqueOrThrow({where:{id:copies[0].id}});
  assert.equal(unpaid.payload.unpaidTableBill,true);
  assert.equal(unpaid.payload.paymentMethod,null);
  assert.equal(unpaid.payload.items.length,2);
  const amountDue = mixed.reduce((sum,t)=>sum+Number(t.total_amount),0);
  assert.equal(unpaid.payload.total,amountDue);
  const render = require('../../print-agent/dist/templates/receipt').generateCustomerReceipt;
  for (const width of [58,80]) {
    const slip = render(unpaid.payload,width).plainText;
    assert.match(slip,/UNPAID TABLE BILL/);
    assert.match(slip,/Amount due:/);
    assert.doesNotMatch(slip,/Payment:|Bill no:/);
  }
  assert.equal((await readTile()).count,2);
  assert.equal(await db.payment.count({where:{order_id:{in:preview.ticketIds}}}),0);
  const settle = source => call(A.staff,'mobile-orders/table-board/settle','POST',{
    source,tableId:table.id,ticketIds:mixed.map(t=>t.id),paymentMethod:'UPI',printReceipt:false
  });
  const [combined,duplicate] = await Promise.all([settle('QR'),settle('POS')]);
  assert.equal(combined.id,duplicate.id);
  assert.equal(combined.orderNumber,'INV-003');
  const sale = await db.order.findUniqueOrThrow({where:{id:combined.id},include:{payments:true,billed_tickets:true,print_jobs:true}});
  assert.equal(sale.billed_tickets.length,2);
  assert.equal(sale.payments.length,1);
  assert.equal(Number(sale.payments[0].amount),mixed.reduce((sum,t)=>sum+Number(t.total_amount),0));
  assert.equal(sale.print_jobs.length,0);
  assert.deepEqual(await counterTickets(),[]);

  assert.equal((await board(A.staff)).tickets.length,0);
  const a = (await place({...body,requestId:require('node:crypto').randomUUID()})).order;
  const b = (await place({...body,requestId:require('node:crypto').randomUUID()})).order;
  await remove(clear([a.id]),409);
  assert.equal((await board(A.staff)).tickets.length,2);
  await remove(clear([a.id,b.id]));
  assert.equal(await occupied(),false);
  assert.equal(await pendingKots(A.staff),0);
  assert.equal(await db.payment.count({where:{order_id:{in:[a.id,b.id]}}}),0);
  const preference = 'mobile-orders/postpaid-kot-setting';
  assert.equal((await call(A.admin,preference)).enabled,false);
  await call(A.staff,preference,'PUT',{enabled:true},403);
  await call(A.owner,preference,'PUT',{enabled:true},403);
  await call(A.admin,preference,'PUT',{enabled:true});
  assert.equal((await call(B.admin,preference)).enabled,false);
  const automatic = {...body,requestId:require('node:crypto').randomUUID()};
  const [placed,retried] = await Promise.all([place(automatic),place(automatic)]);
  assert.equal(placed.order.id,retried.order.id);
  const jobs = await db.printJob.findMany({where:{order_id:placed.order.id}});
  assert.deepEqual(jobs.map(j=>j.document_type),['KOT']);
  assert.ok((await kitchen()).some(t=>t.id===placed.order.id));
  assert.equal(await pendingKots(A.staff),0);
  assert.equal(placed.order.paymentStatus,'PENDING');
  await call(A.admin,preference,'PUT',{enabled:false});
  const manual = (await place({...body,requestId:require('node:crypto').randomUUID()})).order;
  assert.equal(await pendingKots(A.staff),1);
  assert.ok(!(await kitchen()).some(t=>t.id===manual.id));
  await close(A.staff,table.id,[placed.order,manual]);
  await call(A.owner,settings,'PUT',mode('PREPAID'));
  await place(body,409);
  const {order} = await place({qrToken:root.unified_qr_token,orderType:'DINE_IN',items:body.items,paymentOption:'pay_at_counter'});
  assert.match(order.orderNumber,/^QR-/);
};
