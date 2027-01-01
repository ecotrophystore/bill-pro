// Bill of materials for one job (one lead / order). Every project is different,
// so each job gets its own list. Prices are never fixed: a line linked to a
// Product Library item takes that item's latest purchase-bill price.
//
// Sheet lines (acrylic, wood) work by area: piece size × pieces, plus expected
// scrap %, priced per square foot. Bill Pro also shows how many pieces fit on
// one sheet, the sheets needed, and a small size change that fits more.

export type SheetLine = {
  id: string;
  kind: 'sheet';
  name: string;
  productId: string | null;
  pieceW: number;        // inches
  pieceH: number;        // inches
  perTrophy: number;     // pieces of this material in one trophy
  sheetW: number;        // inches (acrylic 8×4 ft = 96 × 48)
  sheetH: number;
  scrapPct: number;      // expected waste on top of the exact area
  priceBasis: 'sheet' | 'sqft';
  typedPrice: number;    // used when no product is linked (or it has no bill yet)
  actualSheets: number | null; // filled after the job
};

export type ItemLine = {
  id: string;
  kind: 'item';
  name: string;          // e.g. "Vinyl print (outside shop)", "Glue", "Gift box"
  productId: string | null;
  perTrophy: number;
  unit: string;
  typedPrice: number;    // per unit
  actualQty: number | null;
};

export type BomLine = SheetLine | ItemLine;

export type Bom = {
  trophies: number;          // how many pieces in the order
  lines: BomLine[];
  assemblyMinutes: number;   // per trophy
  labourPerHour: number;
  actualAssemblyMinutes: number | null; // total, after the job
};

export type PriceLookup = (productId: string) => number | undefined;

const r2 = (n: number) => Math.round(n * 100) / 100;
const sqft = (w: number, h: number) => (w * h) / 144;
export const GAP_IN = 0.125; // cutting gap between pieces (laser kerf + margin)

/** How many pieces of w×h fit on a W×H sheet in a straight grid, trying both turns. */
export function piecesPerSheet(w: number, h: number, W: number, H: number, gap = GAP_IN): number {
  if (!(w > 0 && h > 0 && W > 0 && H > 0)) return 0;
  const fit = (a: number, b: number) => Math.floor((W + gap) / (a + gap)) * Math.floor((H + gap) / (b + gap));
  return Math.max(fit(w, h), fit(h, w));
}

export function unitPrice(line: BomLine, price: PriceLookup): { price: number; live: boolean } {
  const live = line.productId ? price(line.productId) : undefined;
  return live !== undefined && live > 0 ? { price: live, live: true } : { price: Number(line.typedPrice) || 0, live: false };
}

export type SheetCalc = {
  pieces: number;
  perSheet: number;
  sheetsNeeded: number;     // whole sheets if cut from fresh sheets
  yieldPct: number;         // share of the sheets used by pieces
  areaSqft: number;         // exact area × (1 + scrap)
  pricePerSqft: number;
  sheetPrice: number;
  cost: number;             // planned
  actualCost: number | null;
  live: boolean;
  tip: SizeTip | null;
  problem: string | null;
};

export type SizeTip = { w: number; h: number; perSheet: number; was: number; sheetsNeeded: number; saves: number };

/** Tries slightly smaller sizes (up to 10% off each side, ¼-inch steps) and returns the best that fits more per sheet. */
export function sizeTip(w: number, h: number, W: number, H: number, pieces: number): SizeTip | null {
  const was = piecesPerSheet(w, h, W, H);
  if (!was || pieces <= 0) return null;
  const sheetsWas = Math.ceil(pieces / was);
  let best: SizeTip | null = null;
  let bestShrink = Infinity;
  const stepsW = Math.floor((w * 0.1) / 0.25);
  const stepsH = Math.floor((h * 0.1) / 0.25);
  for (let i = 0; i <= stepsW; i++) {
    for (let j = 0; j <= stepsH; j++) {
      if (i === 0 && j === 0) continue;
      const nw = r2(w - i * 0.25), nh = r2(h - j * 0.25);
      const per = piecesPerSheet(nw, nh, W, H);
      const sheets = Math.ceil(pieces / per);
      if (per <= was || sheets >= sheetsWas) continue;
      // Fewest sheets first; then the smallest change to the design.
      if (!best || sheets < best.sheetsNeeded || (sheets === best.sheetsNeeded && i + j < bestShrink)) {
        best = { w: nw, h: nh, perSheet: per, was, sheetsNeeded: sheets, saves: sheetsWas - sheets };
        bestShrink = i + j;
      }
    }
  }
  return best;
}

export function calcSheet(line: SheetLine, trophies: number, price: PriceLookup): SheetCalc {
  const pieces = Math.max(0, Math.round(trophies * (Number(line.perTrophy) || 0)));
  const perSheet = piecesPerSheet(line.pieceW, line.pieceH, line.sheetW, line.sheetH);
  const sheetArea = sqft(line.sheetW, line.sheetH);
  const { price: p, live } = unitPrice(line, price);
  const pricePerSqft = line.priceBasis === 'sheet' ? (sheetArea > 0 ? p / sheetArea : 0) : p;
  const sheetPrice = pricePerSqft * sheetArea;
  const areaSqft = r2(pieces * sqft(line.pieceW, line.pieceH) * (1 + (Number(line.scrapPct) || 0) / 100));
  const sheetsNeeded = perSheet > 0 ? Math.ceil(pieces / perSheet) : 0;
  const yieldPct = sheetsNeeded > 0 ? Math.round((pieces * sqft(line.pieceW, line.pieceH) * 100) / (sheetsNeeded * sheetArea)) : 0;
  let problem: string | null = null;
  if (!(line.pieceW > 0 && line.pieceH > 0)) problem = 'Enter the piece size';
  else if (perSheet === 0) problem = 'Piece is bigger than the sheet';
  else if (!(p > 0)) problem = 'No price yet: link a material with a purchase bill, or type a price';
  return {
    pieces, perSheet, sheetsNeeded, yieldPct, areaSqft,
    pricePerSqft: r2(pricePerSqft), sheetPrice: r2(sheetPrice),
    cost: r2(areaSqft * pricePerSqft),
    actualCost: line.actualSheets === null || line.actualSheets === undefined ? null : r2(line.actualSheets * sheetPrice),
    live,
    tip: problem ? null : sizeTip(line.pieceW, line.pieceH, line.sheetW, line.sheetH, pieces),
    problem,
  };
}

export type ItemCalc = { qty: number; unitPrice: number; cost: number; actualCost: number | null; live: boolean; problem: string | null };

export function calcItem(line: ItemLine, trophies: number, price: PriceLookup): ItemCalc {
  const qty = r2(trophies * (Number(line.perTrophy) || 0));
  const { price: p, live } = unitPrice(line, price);
  return {
    qty, unitPrice: p, cost: r2(qty * p),
    actualCost: line.actualQty === null || line.actualQty === undefined ? null : r2(line.actualQty * p),
    live,
    problem: p > 0 ? null : 'No price yet',
  };
}

export type BomTotals = {
  materials: number;
  labour: number;
  total: number;
  perTrophy: number;
  actual: { materials: number; labour: number; total: number; complete: boolean } | null;
  problems: number;
};

export function bomTotals(bom: Bom, price: PriceLookup): BomTotals {
  let materials = 0, actualMaterials = 0, problems = 0, anyActual = false, allActual = bom.lines.length > 0;
  for (const l of bom.lines) {
    const c = l.kind === 'sheet' ? calcSheet(l, bom.trophies, price) : calcItem(l, bom.trophies, price);
    materials += c.cost;
    if (c.problem) problems++;
    if (c.actualCost !== null) { anyActual = true; actualMaterials += c.actualCost; } else allActual = false;
  }
  const labour = r2(((bom.trophies * (Number(bom.assemblyMinutes) || 0)) / 60) * (Number(bom.labourPerHour) || 0));
  const total = r2(materials + labour);
  const hasActualLabour = bom.actualAssemblyMinutes !== null && bom.actualAssemblyMinutes !== undefined;
  const actualLabour = hasActualLabour ? r2(((bom.actualAssemblyMinutes as number) / 60) * (Number(bom.labourPerHour) || 0)) : 0;
  return {
    materials: r2(materials), labour, total,
    perTrophy: bom.trophies > 0 ? r2(total / bom.trophies) : 0,
    actual: anyActual || hasActualLabour
      ? { materials: r2(actualMaterials), labour: actualLabour, total: r2(actualMaterials + actualLabour), complete: allActual && hasActualLabour }
      : null,
    problems,
  };
}

/** Margin on the order value (before GST), as a %. */
export function marginPct(orderValue: number, cost: number): number | null {
  return orderValue > 0 ? Math.round(((orderValue - cost) / orderValue) * 1000) / 10 : null;
}

let seq = 0;
export const newId = () => `l${Date.now().toString(36)}${(seq++).toString(36)}`;

export function newSheetLine(name = 'Acrylic 3 mm'): SheetLine {
  return { id: newId(), kind: 'sheet', name, productId: null, pieceW: 0, pieceH: 0, perTrophy: 1, sheetW: 96, sheetH: 48, scrapPct: 10, priceBasis: 'sheet', typedPrice: 0, actualSheets: null };
}
export function newItemLine(name = ''): ItemLine {
  return { id: newId(), kind: 'item', name, productId: null, perTrophy: 1, unit: 'pc', typedPrice: 0, actualQty: null };
}
export function emptyBom(trophies = 0): Bom {
  return { trophies, lines: [], assemblyMinutes: 0, labourPerHour: 100, actualAssemblyMinutes: null };
}

/** Lead quantity is free text ("50", "50 pcs", "40-50"); take the first number. */
export function trophiesFromLead(q: unknown): number {
  const m = /\d+/.exec(String(q ?? ''));
  return m ? Number(m[0]) : 0;
}
