#!/usr/bin/env bash
set -euo pipefail
node --test scripts/release-automation.test.mjs scripts/check-staged.test.mjs
node --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
assert.equal(read('plugins/jobkit/plugin.json').version, read('plugins/jobkit/.claude-plugin/plugin.json').version);
for (const file of ['.agents/plugins/marketplace.json', '.claude-plugin/marketplace.json']) read(file);
NODE
