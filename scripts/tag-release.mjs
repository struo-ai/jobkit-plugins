import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function tagRelease(env, {
  git = args => execFileSync('git', args, { encoding: 'utf8' }).trim(),
  request = fetch,
  changelog = () => readFileSync('CHANGELOG.md', 'utf8'),
  source = () => JSON.parse(readFileSync('.github/release-source.json', 'utf8')),
} = {}) {
  const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
  requireValue(env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF === 'refs/heads/main', 'Only a release merged to main can create a tag');
  requireValue(/^struo-ai\/[a-zA-Z0-9._-]+$/.test(env.GITHUB_REPOSITORY ?? ''), 'Unexpected source repository');
  requireValue(/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? '') && git(['rev-parse', 'HEAD']) === env.GITHUB_SHA, 'Unexpected source revision');
  requireValue(Boolean(env.GH_TOKEN), 'Configure RELEASE_TOKEN with contents and pull requests write access');
  const match = /^chore\(release\): v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(?: \(#\d+\))?$/.exec(git(['log', '-1', '--format=%s']));
  requireValue(Boolean(match), 'Require a release commit with a stable semantic version');
  const version = match[1];
  requireValue(new RegExp('^##?\\s+\\[?v?' + version.replaceAll('.', '\\.') + '(?:\\]|\\s|$)', 'm').test(changelog()), 'The version must appear in CHANGELOG.md');
  const prepared = source();
  requireValue(prepared?.version === version && /^[a-f0-9]{40}$/.test(prepared?.commit ?? '') && git(['rev-parse', 'HEAD^']) === prepared.commit, 'Main changed after release preparation; refresh the release PR before tagging');
  const tag = 'v' + version;
  const base = 'https://api.github.com/repos/' + env.GITHUB_REPOSITORY;
  const api = async (endpoint, method = 'GET', body) => request(base + endpoint, {
    method, redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + env.GH_TOKEN, Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const existing = await api('/git/ref/tags/' + tag);
  if (existing.ok) {
    let object = (await existing.json()).object;
    for (let depth = 0; object?.type === 'tag' && depth < 5; depth++) {
      const response = await api('/git/tags/' + object.sha);
      requireValue(response.ok, 'Cannot resolve existing release tag');
      object = (await response.json()).object;
    }
    requireValue(object?.type === 'commit' && object.sha === env.GITHUB_SHA, 'Existing tag points to another revision');
    return { tag, created: false };
  }
  requireValue(existing.status === 404, 'Cannot check existing release tag');
  const result = await api('/git/refs', 'POST', { ref: 'refs/tags/' + tag, sha: env.GITHUB_SHA });
  requireValue(result.ok, 'Tag creation failed; rerun to reconcile the existing tag before retrying');
  return { tag, created: true };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await tagRelease(process.env))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
