// Where is this order in production? One list of steps per order, shared with
// the production board. Production and admin can move the order to any step,
// and add, rename, reorder or remove steps for this order. Everyone else sees
// the same list read-only.
import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Save, X, LayoutTemplate } from 'lucide-react';
import toast from 'react-hot-toast';
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { Card, PrimaryButton, QuietButton } from '../CRM/LeadWorkTabs';
import {
  DEFAULT_TEMPLATE, buildStepChange, cleanStep, currentStepId, guessBoardStage, newStepId, orderQuantity,
  stepStates, stepsForLead, stepsFromTemplate, type ProductionStep, type StepTemplate,
} from '../../utils/productionSteps';
import { askConfirm, askText } from '../../lib/askConfirm';

const fmt = (ms?: number) =>
  ms ? new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';

export const ProductionStepper: React.FC<{ lead: any }> = ({ lead }) => {
  const { dbUser } = useAuth();
  const canEdit = dbUser?.role === 'admin' || dbUser?.role === 'production';
  const who = dbUser?.name || dbUser?.email || 'Production';

  const steps = useMemo(() => stepsForLead(lead), [lead]);
  const currentId = currentStepId(lead, steps);
  const states = stepStates(steps, currentId);
  const currentIdx = steps.findIndex((s) => s.id === currentId);
  const nextStep = currentIdx >= 0 ? steps[currentIdx + 1] : steps[0];
  const allDone = currentIdx === steps.length - 1 && !!lead?.production_all_done_at;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ProductionStep[]>([]);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [templates, setTemplates] = useState<StepTemplate[]>([]);

  useEffect(() => {
    if (!editing) return;
    return onSnapshot(query(collection(db, 'production_templates'), orderBy('name')), (snap) =>
      setTemplates(snap.docs.map((d) => ({ id: d.id, ...(d.data() as StepTemplate) })))
    );
  }, [editing]);

  const moveTo = async (stepId: string) => {
    if (!canEdit || stepId === currentId) return;
    const change = buildStepChange(lead, steps, stepId, who);
    if (!change) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'leads', lead.id), {
        ...change.updates,
        production_all_done_at: null,
        production_step_history: arrayUnion({ from: change.from?.name || null, to: change.to.name, by: who, at: Date.now() }),
        updated_at: serverTimestamp(),
      });
      await addDoc(collection(db, 'activities'), {
        lead_id: lead.id,
        type: 'production_stage_changed',
        content: `🏭 Production: ${change.from ? `"${change.from.name}" ➔ ` : ''}"${change.to.name}" by ${who}.`,
        user_name: who,
        user_id: dbUser?.id || '',
        created_at: serverTimestamp(),
      });
      toast.success(`Now at: ${change.to.name}`);
    } catch (err: any) {
      toast.error('Could not change the step: ' + (err?.message || 'unknown error'));
    } finally { setSaving(false); }
  };

  const finishAll = async () => {
    const last = steps[steps.length - 1];
    if (!last) return;
    setSaving(true);
    try {
      const change = buildStepChange(lead, steps, last.id, who)!;
      const stamped = (change.updates.production_batch_stages as ProductionStep[]).map((s) => (s.id === last.id ? { ...s, done_at: Date.now(), done_by: who } : s));
      await updateDoc(doc(db, 'leads', lead.id), {
        ...change.updates,
        production_batch_stages: stamped,
        production_all_done_at: Date.now(),
        production_step_history: arrayUnion({ from: change.from?.name || null, to: 'All steps done', by: who, at: Date.now() }),
        updated_at: serverTimestamp(),
      });
      toast.success('Production finished for this order');
    } finally { setSaving(false); }
  };

  const startEdit = () => { setDraft(steps.map((s) => ({ ...s }))); setEditing(true); };

  const saveDraft = async () => {
    const cleaned = draft.map((s) => ({ ...s, name: s.name.trim() })).filter((s) => s.name);
    if (cleaned.length === 0) { toast.error('Keep at least one step'); return; }
    const ordered = cleaned.map((s, i) => cleanStep({ ...s, order: i + 1, board_stage_id: s.board_stage_id || guessBoardStage(s.name) }));
    const keepCurrent = ordered.some((s) => s.id === currentId) ? currentId : ordered[0].id;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'leads', lead.id), {
        production_batch_stages: ordered,
        production_current_step_id: keepCurrent,
        updated_at: serverTimestamp(),
      });
      setEditing(false);
      toast.success('Steps saved for this order');
    } catch (err: any) {
      toast.error('Could not save steps: ' + (err?.message || 'unknown error'));
    } finally { setSaving(false); }
  };

  const addStep = () => {
    const name = newName.trim();
    if (!name) return;
    const id = newStepId(name, new Set(draft.map((s) => s.id)));
    setDraft([...draft, { id, name, order: draft.length + 1, target_quantity: orderQuantity(lead), completed_quantity: 0, unit: 'pcs', board_stage_id: guessBoardStage(name) }]);
    setNewName('');
  };

  const shift = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= draft.length) return;
    const copy = [...draft];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    setDraft(copy);
  };

  const applyTemplate = async (t: StepTemplate) => {
    if (!await askConfirm(`Replace this order's steps with "${t.name}"? Piece counts on removed steps are dropped.`)) return;
    setDraft(stepsFromTemplate(t, orderQuantity(lead)));
  };

  const saveAsTemplate = async () => {
    const name = await askText({ title: 'Name this set of steps', placeholder: 'e.g. Medal with ribbon', required: true });
    if (!name?.trim()) return;
    await addDoc(collection(db, 'production_templates'), {
      name: name.trim(),
      steps: draft.filter((s) => s.name.trim()).map((s) => cleanStep({ name: s.name.trim(), board_stage_id: s.board_stage_id } as ProductionStep)),
      created_by: who,
      created_at: serverTimestamp(),
    });
    toast.success('Saved as a template for future orders');
  };

  /* ---------- Edit mode ---------- */
  if (editing) {
    return (
      <Card
        title="Edit steps for this order"
        subtitle="Changes apply to this order only. Save as a template to reuse them."
        action={
          <>
            <QuietButton onClick={() => setEditing(false)}><X size={14} aria-hidden /> Cancel</QuietButton>
            <PrimaryButton disabled={saving} onClick={saveDraft}><Save size={14} aria-hidden /> Save steps</PrimaryButton>
          </>
        }
      >
        <ol className="space-y-2">
          {draft.map((s, i) => (
            <li key={s.id} className="flex items-center gap-2">
              <span className="w-6 shrink-0 text-right text-xs tabular-nums text-secondary">{i + 1}.</span>
              <input
                value={s.name}
                onChange={(e) => setDraft(draft.map((d) => (d.id === s.id ? { ...d, name: e.target.value } : d)))}
                className="h-9 min-w-0 flex-1 rounded-input bg-surface px-3 text-sm text-ink outline-none focus:ring-2 focus:ring-primary/30"
                aria-label={`Step ${i + 1} name`}
              />
              <button type="button" onClick={() => shift(i, -1)} disabled={i === 0} className="grid h-9 w-9 shrink-0 place-items-center rounded-btn text-secondary hover:bg-well disabled:opacity-30" aria-label="Move up"><ChevronUp size={16} /></button>
              <button type="button" onClick={() => shift(i, 1)} disabled={i === draft.length - 1} className="grid h-9 w-9 shrink-0 place-items-center rounded-btn text-secondary hover:bg-well disabled:opacity-30" aria-label="Move down"><ChevronDown size={16} /></button>
              <button type="button" onClick={() => setDraft(draft.filter((d) => d.id !== s.id))} className="grid h-9 w-9 shrink-0 place-items-center rounded-btn text-secondary hover:bg-error/10 hover:text-error" aria-label={`Remove ${s.name}`}><Trash2 size={15} /></button>
            </li>
          ))}
        </ol>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); addStep(); }}>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New step, e.g. Gold foil sticker"
            className="h-9 min-w-0 flex-1 rounded-input bg-surface px-3 text-sm text-ink outline-none focus:ring-2 focus:ring-primary/30"
          />
          <PrimaryButton type="submit" disabled={!newName.trim()}><Plus size={14} aria-hidden /> Add step</PrimaryButton>
        </form>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-black/[0.06] pt-3">
          <LayoutTemplate size={14} className="text-secondary" aria-hidden />
          <span className="text-xs text-secondary">Start from:</span>
          {[DEFAULT_TEMPLATE, ...templates].map((t) => (
            <span key={t.id || 'default'} className="inline-flex items-center rounded-full bg-surface text-xs">
              <button type="button" onClick={() => applyTemplate(t)} className="px-3 py-1.5 font-semibold text-ink hover:text-primary-dark">{t.name}</button>
              {t.id && (
                <button type="button" onClick={async () => { if (await askConfirm(`Delete template "${t.name}"?`)) void deleteDoc(doc(db, 'production_templates', t.id!)); }} className="pr-2 text-secondary hover:text-error" aria-label={`Delete template ${t.name}`}><X size={12} /></button>
              )}
            </span>
          ))}
          <QuietButton onClick={saveAsTemplate} className="ml-auto">Save as template</QuietButton>
        </div>
      </Card>
    );
  }

  /* ---------- View mode ---------- */
  const current = steps[currentIdx];
  return (
    <Card
      title="Production stage"
      subtitle={allDone ? 'All steps done' : current ? `Now: ${current.name}` : 'Not started'}
      action={canEdit && (
        <>
          <QuietButton onClick={startEdit}><Pencil size={14} aria-hidden /> Edit steps</QuietButton>
          {!allDone && (nextStep ? (
            <PrimaryButton disabled={saving} onClick={() => void moveTo(nextStep.id)}>Next: {nextStep.name.length > 22 ? `${nextStep.name.slice(0, 21)}…` : nextStep.name}</PrimaryButton>
          ) : (
            <PrimaryButton disabled={saving} onClick={finishAll}><Check size={14} aria-hidden /> Mark all done</PrimaryButton>
          ))}
        </>
      )}
    >
      <ol className="relative">
        {steps.map((s, i) => {
          const st = allDone ? 'done' : states[s.id];
          const last = i === steps.length - 1;
          return (
            <li key={s.id} className="relative flex gap-3 pb-3 last:pb-0">
              {!last && <span className={`absolute left-[11px] top-6 bottom-0 w-0.5 ${st === 'done' ? 'bg-primary/50' : 'bg-well'}`} aria-hidden />}
              <span
                className={`relative z-10 mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums ${
                  st === 'done' ? 'bg-primary text-white' : st === 'current' ? 'bg-paper text-primary ring-2 ring-primary' : 'bg-well text-secondary'
                }`}
              >
                {st === 'done' ? <Check size={13} aria-hidden /> : i + 1}
              </span>
              <button
                type="button"
                disabled={!canEdit || saving}
                onClick={() => void moveTo(s.id)}
                className={`min-w-0 flex-1 rounded-input px-2 py-0.5 text-left ${canEdit ? 'hover:bg-surface' : 'cursor-default'} ${st === 'current' ? 'bg-primary/[0.06]' : ''}`}
                title={canEdit && st !== 'current' ? 'Set as current step' : undefined}
              >
                <span className={`block text-sm [overflow-wrap:anywhere] ${st === 'current' ? 'font-bold text-ink' : st === 'done' ? 'text-ink/80' : 'text-secondary'}`}>
                  {s.name}
                  {st === 'current' && <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Now</span>}
                </span>
                {(s.done_at || s.target_quantity > 1) && (
                  <span className="block text-xs text-secondary tabular-nums">
                    {s.target_quantity > 1 ? `${s.completed_quantity}/${s.target_quantity} pcs` : ''}
                    {s.done_at && st === 'done' ? `${s.target_quantity > 1 ? ' · ' : ''}done ${fmt(s.done_at)}${s.done_by ? ` by ${s.done_by}` : ''}` : ''}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      {!canEdit && <p className="mt-3 text-xs text-secondary">The production team updates this. It changes here as soon as they move the order.</p>}
    </Card>
  );
};
