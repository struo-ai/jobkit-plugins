import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const tag = process.env.GITHUB_REF_NAME;
if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag ?? ''))
  throw new Error('Require a stable version tag');
const source = existsSync('CHANGELOG.md') ? readFileSync('CHANGELOG.md', 'utf8') : '';
const lines = source.split('\n');
const header = new RegExp('^##?\\s+\\[?v?' + tag.slice(1).replaceAll('.', '\\.') + '(?:\\]|\\s|$)');
const start = lines.findIndex(line => header.test(line));
if (start >= 0) {
  const end = lines.findIndex((line, index) => index > start && /^##?\s/.test(line));
  console.log(lines.slice(start, end < 0 ? undefined : end).join('\n').trim());
} else {
  const repository = process.env.GITHUB_REPOSITORY;
  if (!/^struo-ai\/[a-zA-Z0-9._-]+$/.test(repository ?? '')) throw new Error('Unexpected repository');
  console.log(execFileSync('gh', ['api', 'repos/' + repository + '/releases/generate-notes',
    '-f', 'tag_name=' + tag, '-f', 'target_commitish=' + process.env.GITHUB_SHA, '--jq', '.body'], { encoding: 'utf8' }).trim());
}
