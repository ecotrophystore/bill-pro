import test from 'node:test';
import assert from 'node:assert/strict';
import { bomTotals, calcItem, calcSheet, emptyBom, marginPct, newItemLine, newSheetLine, piecesPerSheet, sizeTip, trophiesFromLead } from './bom';

const none = () => undefined;

test('bom: pieces per sheet tries both turns and leaves a cutting gap', () => {
  assert.equal(piecesPerSheet(8, 10, 96, 48, 0), 54);          // 12 × 4 = 48 one way, 9 × 6 = 54 turned
  assert.equal(piecesPerSheet(10, 8, 96, 48, 0), piecesPerSheet(8, 10, 96, 48, 0));
  assert.equal(piecesPerSheet(12, 12, 96, 48, 0), 32);
  assert.equal(piecesPerSheet(12, 12, 96, 48), 21);            // the cutting gap costs a column and a row
  assert.equal(piecesPerSheet(100, 10, 96, 48), 0);
});

test('bom: sheet line costs by area plus scrap, priced from a per-sheet bill', () => {
  const l = { ...newSheetLine(), pieceW: 8, pieceH: 6, perTrophy: 1, scrapPct: 10, priceBasis: 'sheet' as const, productId: 'p1' };
  const c = calcSheet(l, 100, (id) => (id === 'p1' ? 3200 : undefined)); // ₹3,200 per 8×4 sheet = ₹100/sq ft
  assert.equal(c.pricePerSqft, 100);
  assert.equal(c.areaSqft, 36.67);                             // 100 × 0.333 × 1.1
  assert.equal(c.cost, 3667);
  assert.equal(c.live, true);
  assert.ok(c.perSheet > 0 && c.sheetsNeeded === Math.ceil(100 / c.perSheet));
});

test('bom: typed price is used when the product has no bill; problems are named', () => {
  const l = { ...newSheetLine(), pieceW: 8, pieceH: 6, priceBasis: 'sqft' as const, typedPrice: 90, productId: 'p9' };
  assert.equal(calcSheet(l, 10, none).live, false);
  assert.equal(calcSheet({ ...l, typedPrice: 0 }, 10, none).problem?.startsWith('No price'), true);
  assert.equal(calcSheet({ ...l, pieceW: 0 }, 10, none).problem, 'Enter the piece size');
  assert.equal(calcSheet({ ...l, pieceW: 200 }, 10, none).problem, 'Piece is bigger than the sheet');
});

test('bom: size tip suggests a slightly smaller piece that needs fewer sheets', () => {
  // 12.2 × 12.2 in with gap: 7 × 3 = 21 per sheet. Slightly smaller fits 7 × 4 = 28.
  const tip = sizeTip(12.2, 12.2, 96, 48, 100);
  assert.ok(tip);
  assert.ok(tip!.perSheet > tip!.was);
  assert.ok(tip!.w <= 12.2 && tip!.h <= 12.2 && tip!.w >= 12.2 * 0.9);
  assert.ok(tip!.saves >= 1);
  assert.equal(String(sizeTip(8.2, 10, 96, 48, 120)!.w).length <= 4, true); // no 7.6999999 sizes
  assert.equal(sizeTip(1, 1, 96, 48, 10), null);               // 10 pieces already fit on one sheet
});

test('bom: item lines, labour and totals; actuals compared when filled', () => {
  const bom = { ...emptyBom(50), assemblyMinutes: 12, labourPerHour: 100 };
  const vinyl = { ...newItemLine('Vinyl print (outside)'), perTrophy: 1, typedPrice: 18 };
  const glue = { ...newItemLine('Glue'), perTrophy: 0.1, typedPrice: 60, productId: 'g' };
  bom.lines = [vinyl, glue];
  assert.equal(calcItem(glue, 50, (id) => (id === 'g' ? 80 : undefined)).cost, 400);
  const t = bomTotals(bom, (id) => (id === 'g' ? 80 : undefined));
  assert.equal(t.materials, 1300);   // 900 vinyl + 400 glue
  assert.equal(t.labour, 1000);      // 50 × 12 min = 10 h × ₹100
  assert.equal(t.total, 2300);
  assert.equal(t.perTrophy, 46);
  assert.equal(t.actual, null);
  bom.lines = [{ ...vinyl, actualQty: 55 }, { ...glue, actualQty: 6 }];
  bom.actualAssemblyMinutes = 660;
  const a = bomTotals(bom, (id) => (id === 'g' ? 80 : undefined)).actual!;
  assert.equal(a.materials, 990 + 480);
  assert.equal(a.labour, 1100);
  assert.equal(a.complete, true);
});

test('bom: margin and lead quantity text', () => {
  assert.equal(marginPct(10000, 6500), 35);
  assert.equal(marginPct(0, 100), null);
  assert.equal(trophiesFromLead('50 pcs'), 50);
  assert.equal(trophiesFromLead('40-50'), 40);
  assert.equal(trophiesFromLead(undefined), 0);
});
