import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stepsForLead, currentStepId, buildStepChange, stepChangeForBoardMove, stepStates, guessBoardStage, newStepId, DEFAULT_TEMPLATE,
} from './productionSteps';

test('steps: new order gets the default template with its quantity', () => {
  const steps = stepsForLead({ required_quantity: '40' });
  assert.equal(steps.length, DEFAULT_TEMPLATE.steps.length);
  assert.equal(steps[0].target_quantity, 40);
  assert.equal(steps[3].board_stage_id, 'uv_laser_engraving');
});

test('steps: old saved step ids still map to board columns', () => {
  const steps = stepsForLead({ production_batch_stages: [
    { id: 'box_packaging', name: '7. Box Packaging', order: 7, target_quantity: 5, completed_quantity: 0 },
    { id: 'toolpath_prep', name: '1. Toolpaths', order: 1, target_quantity: 5, completed_quantity: 5 },
  ] });
  assert.deepEqual(steps.map((s) => s.id), ['toolpath_prep', 'box_packaging']);
  assert.equal(steps[1].board_stage_id, 'ready_for_dispatch');
});

test('steps: current step falls back to the board column, then to piece counts', () => {
  const lead = { required_quantity: 10, production_stage_id: 'assembly_polish' };
  assert.equal(currentStepId(lead), 'assembly');
  const counted = { production_batch_stages: [
    { id: 'a', name: 'Cut', order: 1, target_quantity: 10, completed_quantity: 10 },
    { id: 'b', name: 'Print', order: 2, target_quantity: 10, completed_quantity: 3 },
  ] };
  assert.equal(currentStepId(counted), 'b');
});

test('steps: moving forward stamps earlier steps done and moves the board card', () => {
  const lead = { required_quantity: 10, status: 'advance_payment' };
  const steps = stepsForLead(lead);
  const change = buildStepChange(lead, steps, 'assembly', 'Ravi', 1000)!;
  const saved = change.updates.production_batch_stages as any[];
  assert.equal(saved[0].done_at, 1000);
  assert.equal(saved[3].done_by, 'Ravi');
  assert.equal(saved[4].done_at, undefined);
  assert.equal(change.updates.production_stage_id, 'assembly_polish');
  assert.equal(change.updates.status, 'production');
  assert.equal(change.to.name, 'Assembly');
});

test('steps: moving back clears later done marks and never moves sales backwards', () => {
  const lead = { required_quantity: 10, status: 'ready_for_dispatch' };
  const steps = stepsForLead(lead);
  const forward = buildStepChange(lead, steps, 'packed_ready_for_dispatch', 'A', 1)!;
  const moved = { ...lead, ...forward.updates };
  const back = buildStepChange(moved, stepsForLead(moved), 'cutting_files_ready', 'A', 2)!;
  assert.ok((back.updates.production_batch_stages as any[]).every((s) => s.done_at === undefined));
  assert.equal(back.updates.status, undefined);
});

test('steps: dragging the board card picks the matching step', () => {
  const lead = { required_quantity: 3, production_current_step_id: 'cutting_files_ready' };
  const u = stepChangeForBoardMove(lead, 'quality_check', 'P')!;
  assert.equal(u.production_current_step_id, 'finishing_and_quality_check');
});

test('steps: states, ids and word guesses', () => {
  const steps = stepsForLead({ required_quantity: 1 });
  const st = stepStates(steps, steps[2].id);
  assert.deepEqual([st[steps[0].id], st[steps[2].id], st[steps[5].id]], ['done', 'current', 'todo']);
  assert.equal(guessBoardStage('Gold foil sublimation'), 'uv_laser_engraving');
  assert.equal(guessBoardStage('Courier booking'), 'ready_for_dispatch');
  assert.equal(guessBoardStage('Client call'), undefined);
  assert.equal(newStepId('Assembly', new Set(['assembly'])), 'assembly_2');
});
