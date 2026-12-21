// Run from any directory. Only a new branch pack is written.
import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const [slug, ...branchIds] = process.argv.slice(2);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
if (!/^[a-z][a-z0-9-]*$/.test(slug ?? '') || !branchIds.length || !branchIds.every(id => uuid.test(id))) {
  throw new Error('Usage: npm run qr:design -- <design-slug> <branch-uuid> [additional-branch-uuid ...]');
}
const root = fileURLToPath(new URL('../src/qr-design/', import.meta.url));
const branches = path.join(root, 'branches');
await mkdir(branches, { recursive: true });
const folder = path.join(branches, slug);
await mkdir(folder); // Fail before writing anything if the pack already exists.
const views = ['Navbar', 'ShellView', 'MenuView', 'ModifierView', 'CartView', 'ServiceView',
  'PaymentView', 'DetailsView', 'ConfirmationView', 'RestrictionView'];
for (const view of views) {
  await copyFile(path.join(root, view + '.tsx'), path.join(folder, view + '.tsx'));
}
await copyFile(path.join(root, 'AGENTS.md'), path.join(folder, 'AGENTS.md'));
const imports = views.map(view => `import ${view} from './${view}';`).join('\n');
const entries = views.map(view => `  ${view[0].toLowerCase() + view.slice(1)}: ${view},`).join('\n');
await writeFile(path.join(folder, 'design.ts'),
  `import type { BranchDesign } from '@/qr-design/branding';\nimport styles from './theme.module.css';\n${imports}\n\nexport default {\n  theme: '${slug}',\n  branchIds: ${JSON.stringify(branchIds)},\n  className: styles.root,\n${entries}\n} satisfies BranchDesign;\n`);
await writeFile(path.join(folder, 'theme.module.css'),
  '/* Scope all selectors to this branch root. RGB tokens use space-separated channels. */\n.root[data-qr-brand] {\n  --qr-ink: 58 10 15;\n  --qr-accent: 91 15 27;\n}\n');
console.log('Created ' + folder);
