import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = process.cwd();
const snapshot = await mkdtemp(path.join(tmpdir(), 'struo-staged-'));
const env = { ...process.env };
for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_PREFIX']) delete env[key];
function git(args, options = {}) {
  const result = spawnSync('git', args, { cwd: root, env: process.env, encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr?.trim() || 'Snapshot Git failed');
  return result.stdout;
}
try {
  git(['-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'checkout-index', '--all',
    '--ignore-skip-worktree-bits', '--prefix=' + snapshot + path.sep]);
  const manifest = path.join(snapshot, 'package.json');
  const workspacePaths = existsSync(manifest) ? (JSON.parse(await readFile(manifest, 'utf8')).workspaces ?? []) : [];
  if (!Array.isArray(workspacePaths) || workspacePaths.some(value =>
    typeof value !== 'string' || path.isAbsolute(value) || value.split(/[\\/]/).includes('..') || /[*?]/.test(value)))
    throw new Error('Declare explicit workspace paths for staged checks');
  const workspaces = await Promise.all(workspacePaths.map(async directory => ({
    directory, name: JSON.parse(await readFile(path.join(snapshot, directory, 'package.json'), 'utf8')).name,
  })));
  const workspaceNames = new Set(workspaces.map(workspace => workspace.name));
  async function linkModules(source, destination) {
    await mkdir(destination, { recursive: true });
    if (!existsSync(source)) return;
    for (const name of await readdir(source)) {
      if (name.startsWith('@')) {
        await mkdir(path.join(destination, name), { recursive: true });
        for (const child of await readdir(path.join(source, name))) {
          if (!workspaceNames.has(name + '/' + child))
            await symlink(path.join(source, name, child), path.join(destination, name, child), 'junction');
        }
      } else if (!workspaceNames.has(name)) {
        const original = path.join(source, name);
        const target = path.join(destination, name);
        if ((await stat(original)).isDirectory()) await symlink(original, target, 'junction');
        else await copyFile(original, target);
      }
    }
  }
  const lockRoots = git(['ls-files', '-z', '--', '**/package-lock.json']).split('\0').filter(Boolean).map(file => path.dirname(file));
  const moduleRoots = new Set(['', ...workspacePaths, ...lockRoots]);
  for (const directory of moduleRoots) {
    const destination = path.join(snapshot, directory, 'node_modules');
    await linkModules(path.join(root, directory, 'node_modules'), destination);
    for (const workspace of workspaces) {
      await mkdir(path.dirname(path.join(destination, workspace.name)), { recursive: true });
      await symlink(path.join(snapshot, workspace.directory), path.join(destination, workspace.name), 'junction');
    }
  }
  const stagedEntries = git(['ls-files', '--stage', '-z']);
  const commonDirectory = git(['rev-parse', '--path-format=absolute', '--git-common-dir']).trim();
  const options = { cwd: snapshot, env };
  git(['init', '--quiet'], options);
  await writeFile(path.join(snapshot, '.git/objects/info/alternates'), path.join(commonDirectory, 'objects') + '\n');
  git(['update-index', '-z', '--index-info'], { ...options, input: stagedEntries });
  for (const reference of ['HEAD', 'refs/remotes/origin/main']) {
    const resolved = spawnSync('git', ['rev-parse', '--verify', reference], { cwd: root, env: process.env, encoding: 'utf8' });
    if (resolved.error) throw resolved.error;
    if (resolved.status === 0) git(['update-ref', reference, resolved.stdout.trim()], options);
  }
  const [command = 'npm', ...args] = process.argv.length > 2 ? process.argv.slice(2) : ['npm', 'run', 'check:commit'];
  const check = spawnSync(command, args, { ...options, stdio: 'inherit', shell: process.platform === 'win32' });
  if (check.error) throw check.error;
  process.exitCode = check.status ?? 1;
} finally {
  await rm(snapshot, { recursive: true, force: true });
}
