import test from 'node:test';
import assert from 'node:assert/strict';
import { tagRelease } from './tag-release.mjs';

const env = { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main',
  GITHUB_REPOSITORY: 'struo-ai/example', GITHUB_SHA: 'a'.repeat(40), GH_TOKEN: 'synthetic-only' };
function fixture({ subject = 'chore(release): v1.2.3 (#42)', source = '## [1.2.3]\n### Fixes\n', head = env.GITHUB_SHA, parent = 'b'.repeat(40), reply } = {}) {
  const calls = [];
  return { calls, options: {
    git: args => args[0] === 'rev-parse' ? (args[1] === 'HEAD^' ? parent : head) : subject,
    source: () => ({ commit: 'b'.repeat(40), version: '1.2.3' }),
    changelog: () => source,
    request: async (url, options) => {
      calls.push({ url, ...options });
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers.Authorization, 'Bearer synthetic-only');
      return reply ? reply(url, options) : { ok: options.method === 'POST', status: options.method === 'POST' ? 201 : 404 };
    },
  } };
}
test('creates only the intended tag at the merged release commit', async () => {
  const mock = fixture();
  assert.deepEqual(await tagRelease(env, mock.options), { tag: 'v1.2.3', created: true });
  assert.equal(mock.calls.length, 2);
  assert.deepEqual(JSON.parse(mock.calls[1].body), { ref: 'refs/tags/v1.2.3', sha: env.GITHUB_SHA });
});
test('invalid branch, revision, token, subject or changelog causes no request', async () => {
  for (const override of [{ GITHUB_REF: 'refs/heads/feature' }, { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_SHA: 'short' }, { GH_TOKEN: '' }, { GITHUB_REPOSITORY: 'other/repository' }]) {
    const mock = fixture();
    await assert.rejects(tagRelease({ ...env, ...override }, mock.options));
    assert.equal(mock.calls.length, 0);
  }
  for (const options of [{ subject: 'fix: unrelated' }, { subject: 'chore(release): v01.2.3' },
    { subject: 'chore(release): v1.2.3-beta' }, { source: '## 1.2.4\n' }, { head: 'b'.repeat(40) }, { parent: 'c'.repeat(40) }]) {
    const mock = fixture(options);
    await assert.rejects(tagRelease(env, mock.options));
    assert.equal(mock.calls.length, 0);
  }
});
test('reruns accept an existing identical tag without writing', async () => {
  const mock = fixture({ reply: () => ({ ok: true, json: async () => ({ object: { type: 'commit', sha: env.GITHUB_SHA } }) }) });
  assert.deepEqual(await tagRelease(env, mock.options), { tag: 'v1.2.3', created: false });
  assert.equal(mock.calls.length, 1);
});
test('annotated tags are resolved and a different target is never overwritten', async () => {
  const annotated = fixture({ reply: url => ({ ok: true, json: async () => ({
    object: url.includes('/git/ref/') ? { type: 'tag', sha: 'b'.repeat(40) } : { type: 'commit', sha: env.GITHUB_SHA },
  }) }) });
  assert.equal((await tagRelease(env, annotated.options)).created, false);
  assert.equal(annotated.calls.length, 2);
  const conflict = fixture({ reply: () => ({ ok: true, json: async () => ({ object: { type: 'commit', sha: 'c'.repeat(40) } }) }) });
  await assert.rejects(tagRelease(env, conflict.options), /another revision/);
  assert.equal(conflict.calls.length, 1);
});
test('authorization failures never become writes; uncertain writes reconcile on rerun', async () => {
  const denied = fixture({ reply: () => ({ ok: false, status: 403 }) });
  await assert.rejects(tagRelease(env, denied.options), /Cannot check/);
  assert.equal(denied.calls.length, 1);
  let created = false;
  const uncertain = fixture({ reply: (_url, options) => {
    if (options.method === 'POST') { created = true; throw new Error('Connection lost after write'); }
    return created ? { ok: true, json: async () => ({ object: { type: 'commit', sha: env.GITHUB_SHA } }) } : { ok: false, status: 404 };
  } });
  await assert.rejects(tagRelease(env, uncertain.options), /Connection lost/);
  assert.equal((await tagRelease(env, uncertain.options)).created, false);
  assert.equal(uncertain.calls.filter(call => call.method === 'POST').length, 1);
});
