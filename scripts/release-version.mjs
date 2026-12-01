import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const version = process.argv[2];
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version ?? ''))
  throw new Error('Require a stable semantic version');
for (const file of ['package.json', 'package-lock.json', 'plugins/jobkit/plugin.json', 'plugins/jobkit/.claude-plugin/plugin.json']) {
  if (!existsSync(file)) continue;
  const value = JSON.parse(readFileSync(file, 'utf8'));
  if (Object.hasOwn(value, 'version')) value.version = version;
  if (file === 'package-lock.json' && value.packages?.['']?.version) value.packages[''].version = version;
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}
