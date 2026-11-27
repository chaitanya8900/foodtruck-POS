import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';

test('sale confirmation only renders a button for documents needing manual printing',async()=>{
  const vite=await createServer({server:{middlewareMode:true,hmr:false,watch:null}, appType:'custom', logLevel:'error'});
  try {
    const {default:ManualPrintButtons}=await vite.ssrLoadModule('/src/components/pos/ManualPrintButtons.tsx');
    for (const [documents,expected] of [
      [[],[]], [['CUSTOMER_RECEIPT'],['Print Token']], [['KOT'],['Print KOT']],
      [['CUSTOMER_RECEIPT','KOT'],['Print Token','Print KOT']]
    ]) {
      const markup=renderToStaticMarkup(createElement(QueryClientProvider,{client:new QueryClient()},
        createElement(ManualPrintButtons,{order:{id:'sale',manualPrintDocuments:documents}})));
      assert.deepEqual([...markup.matchAll(/>(Print (?:Token|KOT))</g)].map(match=>match[1]),expected);
    }
  } finally {await vite.close();}
});
