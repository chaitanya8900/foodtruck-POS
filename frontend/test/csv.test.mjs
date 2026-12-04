import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('CSV export quotes text and keeps formula-like names literal', async (t) => {
  const vite = await createServer({server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom',logLevel:'error'});
  t.after(() => vite.close());
  const { csvText } = await vite.ssrLoadModule('/src/utils/csv.ts');
  assert.equal(csvText('Tea, "large"'), '"Tea, ""large"""');
  for (const name of ['=1+1', ' +1', '-2', '@item', '\tname', '\nname']) {
    assert.equal(csvText(name), '"' + "'" + name + '"');
  }
});
