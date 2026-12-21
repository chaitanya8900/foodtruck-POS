import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as el } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Outlet, Route, Routes, StaticRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';

test('QR menu designs receive filtered items, actions and browse-only state from the existing controller', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, logLevel: 'error' });
  try {
    const { default: Menu } = await vite.ssrLoadModule('/src/pages/customer/CustomerMenuPage.tsx');
    const { default: Navbar } = await vite.ssrLoadModule('/src/qr-design/Navbar.tsx');
    const { getQrBrand, indexDesigns, QrDesignContext } = await vite.ssrLoadModule('/src/qr-design/branding.ts');
    assert.equal(getQrBrand(undefined), undefined);
    assert.equal(getQrBrand('unassigned-test-branch'), undefined);
    const sample = { branchIds: ['branch-a', 'branch-b'], theme: 'test-cafe' };
    const registry = indexDesigns([sample]);
    assert.equal(registry.get('branch-b'), sample);
    assert.equal(registry.get('unassigned'), undefined);
    assert.throws(() => indexDesigns([sample, { ...sample, branchIds: ['BRANCH-A'] }]), /duplicate/);
    const client = new QueryClient();
    client.setQueryData(['publicMenu', 'sample'], { categories: [{ id: 'drinks', name: 'Drinks', items: [
      { id: 'coffee', name: 'Coffee', price: 80, isAvailable: true },
      { id: 'tea', name: 'Tea', price: 50, isAvailable: false }
    ] }] });
    const render = (context, brand) => renderToStaticMarkup(el(QueryClientProvider, { client },
      el(StaticRouter, { location: '/order/t/sample' }, el(Routes, null,
        el(Route, { path: '/order/t/:qrToken', element: el(Outlet, { context }) },
          el(Route, { index: true, element: el(QrDesignContext.Provider, {value: brand}, el(Menu)) }))))));
    for (const billingMode of ['PREPAID', 'POSTPAID']) {
      const normal = render({ billingMode });
      assert.match(normal, /qr-menu-item bg-white/);
      assert.match(normal, /Coffee/);
      assert.match(normal, /Tea/);
      assert.equal(normal.match(/title="Add item"/g)?.length, 1);
      assert.doesNotMatch(render({ billingMode, qrMode: 'browse' }), /title="Add item"/);
      const custom = render({ billingMode }, { menuView: props => {
        assert.equal(typeof props.handleItemClick, 'function');
        return el('h2', null, props.sortedCategories[0].name);
      } });
      assert.match(custom, /<h2>Drinks<\/h2>/);
    }
    const navbar = logoUrl => renderToStaticMarkup(el(Navbar, { businessName: 'Test Café', logoUrl }));
    assert.match(navbar('/logo.svg'), /<img[^>]*src="\/logo.svg"/);
    assert.doesNotMatch(navbar(), /<img/);
    assert.match(navbar(), /Test Café/);
  } finally {
    await vite.close();
  }
});
