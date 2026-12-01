import { execFileSync } from 'node:child_process';
const env = process.env;
const stable = /^refs\/tags\/v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
if (!((env.GITHUB_EVENT_NAME === 'push' && stable.test(env.GITHUB_REF ?? '')) ||
  (env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_REF === 'refs/heads/main')))
  throw new Error('Require a stable version tag or manual main rehearsal');
execFileSync('git', ['merge-base', '--is-ancestor', 'HEAD', 'origin/main'], { stdio: 'inherit' });
