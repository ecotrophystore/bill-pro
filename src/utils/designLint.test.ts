// Fails when any file breaks DESIGN.md more than it did before. New files must
// be clean. After cleaning a file: npx tsx scripts/designBaseline.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countAll, countFile, worse, type Counts } from './designLint';

test('no screen gets further from the design standard', () => {
  const base: Counts = JSON.parse(readFileSync('src/utils/designBaseline.json', 'utf8'));
  const problems = worse(countAll('.'), base);
  assert.deepEqual(problems, [], `Design standard (DESIGN.md) broken:\n${problems.join('\n')}`);
});

test('the rules catch what they should and nothing else', () => {
  assert.deepEqual(countFile(`<div className="bg-gray-100 text-[#333] shadow-neo-raised rounded-xl text-[13px] font-black transition-all" onClick={f}>`),
    { rawColor: 1, hexClass: 1, neoShadow: 1, rawRadius: 1, oddTextSize: 1, heavyWeight: 1, transitionAll: 1, clickableDiv: 1 });
  assert.deepEqual(countFile(`if (!window.confirm('x')) return; alert('y'); notify.info('z'); await askConfirm('ok');`), { popup: 2 });
  assert.deepEqual(countFile(`<button className="rounded-card bg-paper shadow-card text-ink text-[11px] text-primary">`), {});
  assert.deepEqual(countFile(`<div className="absolute bg-transparent shadow-xl">`), { seeThrough: 1, genericShadow: 1 });
  assert.deepEqual(countFile(`<div className="bg-surface0 p-2">`), { unknownColor: 1 });
  assert.deepEqual(countFile(`<div className="bg-surface-hover text-error-dark bg-primary-light/10 bg-paper text-ink">`), {});
  assert.deepEqual(countFile(`<div className="bg-transparent backdrop-blur-md p-2">`), { glass: 1 });
  assert.deepEqual(countFile(`<input className="bg-transparent outline-none">`), {});
});
