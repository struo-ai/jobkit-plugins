import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const runner = fileURLToPath(new URL('./check-staged.mjs', import.meta.url));
function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'staged-check-test-'));
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_PREFIX', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) delete env[key];
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8',
    env: { ...env, GIT_DIR: path.join(root, '.git'), GIT_WORK_TREE: root, GIT_INDEX_FILE: path.join(root, '.git/index') } }).trim();
  const write = (file, value) => { mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); writeFileSync(path.join(root, file), value); };
  git(['init', '--quiet']);
  git(['config', 'core.hooksPath', path.join(root, '.fixture-hooks')]);
  git(['config', 'user.name', 'Fixture']);
  git(['config', 'user.email', 'fixture@example.invalid']);
  const run = script => spawnSync(process.execPath, [runner, process.execPath, script], { cwd: root, encoding: 'utf8',
    env: { ...env, GIT_DIR: path.join(root, '.git'), GIT_WORK_TREE: root, GIT_INDEX_FILE: path.join(root, '.git/index') } });
  return { root, git, write, run, remove: () => rmSync(root, { recursive: true, force: true }) };
}
test('checks exactly the staged content and preserves partial staging on success and failure', () => {
  const f = fixture();
  try {
    f.write('value.txt', 'base');
    f.write('verify.mjs', "import { readFileSync } from 'node:fs'; import assert from 'node:assert/strict'; assert.equal(readFileSync('value.txt', 'utf8'), 'staged');\n");
    f.write('fail.mjs', 'process.exitCode = 17;\n');
    f.git(['add', '.']);
    f.git(['-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture']);
    f.write('value.txt', 'staged');
    f.git(['add', 'value.txt']);
    f.write('value.txt', 'unstaged');
    const before = f.git(['write-tree']);
    const success = f.run('verify.mjs');
    assert.equal(success.status, 0, success.stderr);
    assert.equal(f.run('fail.mjs').status, 17);
    assert.equal(f.git(['write-tree']), before);
    assert.equal(readFileSync(path.join(f.root, 'value.txt'), 'utf8'), 'unstaged');
  } finally { f.remove(); }
});
test('workspace imports resolve to the index rather than the dirty original package', () => {
  const f = fixture();
  try {
    f.write('package.json', JSON.stringify({ private: true, workspaces: ['packages/core'] }));
    f.write('packages/core/package.json', JSON.stringify({ name: '@fixture/core', type: 'module', exports: './index.mjs' }));
    f.write('packages/core/index.mjs', "export const value = 'staged';\n");
    f.write('verify.mjs', "import { value } from '@fixture/core'; import assert from 'node:assert/strict'; assert.equal(value, 'staged');\n");
    f.git(['add', '.']);
    f.git(['-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture']);
    f.write('packages/core/index.mjs', "export const value = 'unstaged';\n");
    mkdirSync(path.join(f.root, 'node_modules/@fixture'), { recursive: true });
    symlinkSync(path.join(f.root, 'packages/core'), path.join(f.root, 'node_modules/@fixture/core'), 'junction');
    const result = f.run('verify.mjs');
    assert.equal(result.status, 0, result.stderr);
    assert.match(readFileSync(path.join(f.root, 'packages/core/index.mjs'), 'utf8'), /unstaged/);
  } finally { f.remove(); }
});
