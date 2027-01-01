// Copies the access table's default levels (src/config/accessModules.ts) into
// firestore.rules, between the ACCESS DEFAULTS markers, so the database and the
// app agree. Run after changing a default:  npx tsx scripts/syncAccessRules.ts
// (src/utils/accessRules.test.ts fails if they drift apart.)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderDefaultsBlock, replaceDefaultsBlock } from '../src/config/accessRulesBlock';

const rulesPath = fileURLToPath(new URL('../firestore.rules', import.meta.url));
const before = readFileSync(rulesPath, 'utf8');
const after = replaceDefaultsBlock(before, renderDefaultsBlock());
if (after === before) console.log('firestore.rules already matches the access table defaults');
else { writeFileSync(rulesPath, after); console.log('Updated the access defaults in firestore.rules'); }
