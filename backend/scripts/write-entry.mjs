import fs from 'node:fs';
import path from 'node:path';

const appName = process.argv[2];
if (!appName) {
  console.error('Usage: node scripts/write-entry.mjs <app-name>');
  process.exit(1);
}

const backendRoot = process.cwd();
const appRoot = path.join(backendRoot, 'dist', 'apps', appName);
const emittedEntry = path.join(appRoot, 'apps', appName, 'src', 'main.js');
const rootEntry = path.join(appRoot, 'main.js');

if (!fs.existsSync(emittedEntry)) {
  console.error(`Compiled entry not found: ${emittedEntry}`);
  process.exit(1);
}

const importPath = `./apps/${appName}/src/main.js`;
const content = `// Generated launcher: keeps the public entrypoint at dist/apps/${appName}/main.js\nimport '${importPath}';\n`;
fs.writeFileSync(rootEntry, content, 'utf8');
console.log(`Entrypoint written: ${rootEntry}`);
