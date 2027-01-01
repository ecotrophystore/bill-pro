// One list of production steps per order, shared by the production board and
// the lead page. The list lives on the lead as `production_batch_stages`
// (each step also carries piece counts); the step being worked on now is
// `production_current_step_id`. A step can point at a production-board column
// (`board_stage_id`) so moving the card on the board moves the step, and
// moving the step moves the card.

export type ProductionStep = {
  id: string;
  name: string;
  order: number;
  target_quantity: number;
  completed_quantity: number;
  unit?: string;
  notes?: string;
  board_stage_id?: string;
  done_at?: number;
  done_by?: string;
};

export type StepTemplate = { id?: string; name: string; steps: { name: string; board_stage_id?: string }[] };

export type StepState = 'done' | 'current' | 'todo';

// Production board columns (DEFAULT_PRODUCTION_STAGES ids).
export const BOARD_STAGES = ['material_prep', 'uv_laser_engraving', 'assembly_polish', 'quality_check', 'ready_for_dispatch'] as const;

export const DEFAULT_TEMPLATE: StepTemplate = {
  name: 'Acrylic + wood trophy',
  steps: [
    { name: 'Cutting files ready', board_stage_id: 'material_prep' },
    { name: 'Wooden bases cut', board_stage_id: 'material_prep' },
    { name: 'Acrylic tops cut and polished', board_stage_id: 'material_prep' },
    { name: 'UV print / laser engraving', board_stage_id: 'uv_laser_engraving' },
    { name: 'Assembly', board_stage_id: 'assembly_polish' },
    { name: 'Finishing and quality check', board_stage_id: 'quality_check' },
    { name: 'Packed, ready for dispatch', board_stage_id: 'ready_for_dispatch' },
  ],
};

// Old step ids from ProductionProgressModal's defaults → board column.
const LEGACY_BOARD: Record<string, string> = {
  toolpath_prep: 'material_prep',
  wood_pieces_cut: 'material_prep',
  acrylic_tops_cut: 'material_prep',
  uv_laser_print: 'uv_laser_engraving',
  base_assembly: 'assembly_polish',
  fully_finished: 'quality_check',
  box_packaging: 'ready_for_dispatch',
};

// Custom steps the team types: guess their board column from the words.
const BOARD_WORDS: [string, RegExp][] = [
  ['ready_for_dispatch', /pack|dispatch|deliver|courier|ship/i],
  ['quality_check', /\bqc\b|quality|inspect|finish|buff/i],
  ['assembly_polish', /assembl|fix|glue|polish|stem/i],
  ['uv_laser_engraving', /uv|laser|engrav|print|sublim|etch/i],
  ['material_prep', /cut|material|file|vector|toolpath|prep|wood|acrylic|metal|raw/i],
];

export function guessBoardStage(name: string): string | undefined {
  return BOARD_WORDS.find(([, re]) => re.test(name))?.[0];
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'step';

export function newStepId(name: string, taken: Set<string>): string {
  const base = slug(name);
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}_${i}`;
  return id;
}

export function stepsFromTemplate(t: StepTemplate, qty: number): ProductionStep[] {
  const taken = new Set<string>();
  return t.steps.map((s, i) => {
    const id = newStepId(s.name, taken);
    taken.add(id);
    return cleanStep({
      id,
      name: s.name,
      order: i + 1,
      target_quantity: qty,
      completed_quantity: 0,
      unit: 'pcs',
      board_stage_id: s.board_stage_id || guessBoardStage(s.name),
    });
  });
}

export function orderQuantity(lead: { required_quantity?: unknown }): number {
  const q = parseInt(String(lead?.required_quantity ?? ''), 10);
  return Number.isFinite(q) && q > 0 ? q : 1;
}

/** The order's steps, sorted; the default template if none saved yet. */
export function stepsForLead(lead: any): ProductionStep[] {
  const saved: ProductionStep[] = Array.isArray(lead?.production_batch_stages) ? lead.production_batch_stages : [];
  if (saved.length === 0) return stepsFromTemplate(DEFAULT_TEMPLATE, orderQuantity(lead));
  return [...saved]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((s) => cleanStep({ ...s, board_stage_id: s.board_stage_id || LEGACY_BOARD[s.id] || guessBoardStage(s.name) }));
}

/** Firestore rejects undefined values; drop them before saving. */
export function cleanStep(s: ProductionStep): ProductionStep {
  return Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) as ProductionStep;
}

/** First step that belongs to a board column, preferring ones not yet done. */
export function stepForBoardStage(steps: ProductionStep[], boardStageId: string): ProductionStep | undefined {
  const matches = steps.filter((s) => s.board_stage_id === boardStageId);
  return matches.find((s) => !s.done_at) || matches[0];
}

export function currentStepId(lead: any, steps: ProductionStep[] = stepsForLead(lead)): string | undefined {
  if (steps.length === 0) return undefined;
  const explicit = lead?.production_current_step_id;
  if (explicit && steps.some((s) => s.id === explicit)) return explicit;
  if (lead?.production_stage_id) {
    const fromBoard = stepForBoardStage(steps, lead.production_stage_id);
    if (fromBoard) return fromBoard.id;
  }
  const unfinished = steps.find((s) => !s.done_at && !(s.target_quantity > 0 && s.completed_quantity >= s.target_quantity));
  return (unfinished || steps[steps.length - 1]).id;
}

export function stepStates(steps: ProductionStep[], currentId?: string): Record<string, StepState> {
  const idx = steps.findIndex((s) => s.id === currentId);
  const out: Record<string, StepState> = {};
  steps.forEach((s, i) => { out[s.id] = idx < 0 ? 'todo' : i < idx ? 'done' : i === idx ? 'current' : 'todo'; });
  return out;
}

/**
 * Firestore updates for moving an order to `targetId`. Earlier steps are
 * stamped done; later ones are cleared. The board column, production status
 * and (forward only) the sales stage follow, the same way the board does.
 */
export function buildStepChange(
  lead: any,
  steps: ProductionStep[],
  targetId: string,
  who: string,
  now: number = Date.now()
): { updates: Record<string, unknown>; from?: ProductionStep; to: ProductionStep } | null {
  const idx = steps.findIndex((s) => s.id === targetId);
  if (idx < 0) return null;
  const fromId = currentStepId(lead, steps);
  const from = steps.find((s) => s.id === fromId);
  const to = steps[idx];
  const next = steps.map((s, i) => {
    const copy: ProductionStep = { ...s };
    if (i < idx) { copy.done_at = s.done_at || now; copy.done_by = s.done_by || who; }
    else { delete copy.done_at; delete copy.done_by; }
    return cleanStep(copy);
  });

  const updates: Record<string, unknown> = {
    production_batch_stages: next,
    production_current_step_id: to.id,
  };
  const board = to.board_stage_id;
  if (board) updates.production_stage_id = board;

  const status = lead?.status;
  if (board === 'ready_for_dispatch') {
    updates.production_status = 'packed';
    if (status === 'production' || status === 'quality_check' || status === 'advance_payment') updates.status = 'ready_for_dispatch';
  } else if (board === 'quality_check') {
    updates.production_status = 'qc_passed';
    if (status === 'production') updates.status = 'quality_check';
  } else {
    updates.production_status = 'in_production';
    if (status === 'advance_payment') updates.status = 'production';
  }
  return { updates, from, to };
}

/** Step changes when the card is dragged to a board column. */
export function stepChangeForBoardMove(lead: any, boardStageId: string, who: string) {
  const steps = stepsForLead(lead);
  const target = stepForBoardStage(steps, boardStageId);
  if (!target) return null;
  const change = buildStepChange(lead, steps, target.id, who);
  if (!change) return null;
  // The board already decides status fields; only take the step list.
  return {
    production_batch_stages: change.updates.production_batch_stages,
    production_current_step_id: change.updates.production_current_step_id,
  };
}
