import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement as el } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StaticRouter, Routes, Route, Outlet } from 'react-router-dom';

test('QR service selection presents the checkout for the branch mode', async () => {
  const vite = await createServer({server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom',logLevel:'error'});
  try {
    const {default: ServiceSelection} = await vite.ssrLoadModule('/src/pages/customer/OrderTypeSelectPage.tsx');
    for (const billingMode of ['PREPAID','POSTPAID']) {
      const context = {billingMode, dineInEnabled:true, takeawayEnabled:true};
      const markup = renderToStaticMarkup(el(QueryClientProvider,{client:new QueryClient()},
        el(StaticRouter,{location:'/order/t/table/order-type'},el(Routes,null,
          el(Route,{path:'/order/t/:qrToken',element:el(Outlet,{context})},
            el(Route,{path:'order-type',element:el(ServiceSelection)}))))));
      assert.equal(markup.includes('Continue to details'),billingMode==='POSTPAID');
      assert.equal(markup.includes('Your name'),false);
      assert.equal(markup.includes('Phone number'),false);
      assert.equal(markup.includes('Continue to Payment'),billingMode==='PREPAID');
    }
  } finally { await vite.close(); }
});

test('prepaid online checkout renders only requested details and gates Pay Now', async () => {
  const vite = await createServer({server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom',logLevel:'error'});
  try {
    const {default: Checkout} = await vite.ssrLoadModule('/src/pages/customer/PaymentSelectPage.tsx');
    for (const name of [false, true]) {
      for (const phone of [false, true]) {
        const taxRate = phone ? 0 : 12.5;
        const context = {billingMode:'PREPAID', business:{taxRate}, dineInEnabled:true, takeawayEnabled:true, onlineContact:{name, phone}};
        const html = renderToStaticMarkup(el(QueryClientProvider,{client:new QueryClient()},
          el(StaticRouter,{location:'/order/t/table/payment'},el(Routes,null,
            el(Route,{path:'/order/t/:qrToken',element:el(Outlet,{context})},
              el(Route,{path:'payment',element:el(Checkout)}))))));
        assert.ok(html.includes('GST / Taxes (' + taxRate + '%)'));
        assert.equal(html.includes('autoComplete="name"'), name);
        assert.equal(html.includes('type="tel"'), phone);
        assert.equal(html.includes('disabled=""'), name || phone);
      }
    }
  } finally { await vite.close(); }
});

test('staff order cards show only the contact details collected for prepaid online QR orders', async () => {
  const vite = await createServer({server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom',logLevel:'error'});
  try {
    const {PrepaidQrContact} = await vite.ssrLoadModule('/src/components/common/PrepaidQrContact.tsx');
    const online = {billing_mode:'PREPAID', source:'QR', paymentMethod:'PHONEPE'};
    for (const compact of [false, true]) {
      const render = order => renderToStaticMarkup(el(PrepaidQrContact, {order, compact}));
      assert.equal(render(online), '');
      for (const customer_name of [undefined, 'Asha']) {
        for (const customer_phone of [undefined, '9876543210']) {
          const html = render({...online, customer_name, customer_phone});
          assert.equal(html.includes('Asha'), Boolean(customer_name));
          assert.equal(html.includes('9876543210'), Boolean(customer_phone));
        }
      }
      assert.equal(render({...online, billing_mode:'POSTPAID', customer_name:'Asha'}), '');
    }
  } finally { await vite.close(); }
});

test('switching table prices preserves quantities and extras without changing the POS menu item', async () => {
  const vite = await createServer({server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom',logLevel:'error'});
  try {
    const {repriceCartItem} = await vite.ssrLoadModule('/src/store/cart.ts');
    const menuItem = {id:'coffee', price:100};
    const draft = {menuItem, quantity:2, unitPrice:100, customizationTotal:10, lineTotal:220};
    const ac = repriceCartItem(draft,125);
    assert.equal(ac.unitPrice,125);
    assert.equal(ac.lineTotal,270);
    assert.equal(menuItem.price,100);
    assert.equal(repriceCartItem(ac,100).lineTotal,220);
  } finally { await vite.close(); }
});
