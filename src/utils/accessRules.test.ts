import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderDefaultsBlock } from '../config/accessRulesBlock';

test('firestore.rules carries the current access table defaults (run npx tsx scripts/syncAccessRules.ts)', () => {
  assert.ok(readFileSync('firestore.rules', 'utf8').includes(renderDefaultsBlock()));
});
