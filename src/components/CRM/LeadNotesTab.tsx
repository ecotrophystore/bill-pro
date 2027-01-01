// Lead "Notes" tab: every note about this lead in one list, wherever it was
// written — the notes drawer on the pipeline board, this page, a stage move,
// the first enquiry, the design brief — each marked with where it came from.
import React, { useMemo } from 'react';
import { Bell, Loader2, Pin, Trash2 } from 'lucide-react';

export type NoteSource = 'note' | 'stage' | 'enquiry' | 'design';

export type UnifiedNote = {
  id: string;
  source: NoteSource;
  text: string;
  at: number; // ms, 0 when unknown
  author?: string;
  category?: string;
  priority?: string;
  stage?: string;
  pinned?: boolean;
  reminderAt?: number;
  reminderStatus?: string;
};

const SOURCE_LABEL: Record<NoteSource, string> = {
  note: 'Note',
  stage: 'Stage move',
  enquiry: 'First enquiry',
  design: 'Design brief'
};

const CATEGORY_LABEL: Record<string, string> = {
  general: 'General',
  call: 'Call',
  whatsapp: 'WhatsApp',
  requirement: 'Requirement',
  urgent: 'Urgent'
};

export const toMillis = (v: any): number => {
  if (!v) return 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
};

/** Gather the lead's notes from every place the app saves one. */
export function collectLeadNotes(lead: any, savedNotes: any[]): UnifiedNote[] {
  const out: UnifiedNote[] = savedNotes.map((n) => ({
    id: n.id,
    source: 'note',
    text: String(n.content || ''),
    at: toMillis(n.created_at),
    author: n.author_name,
    category: n.category,
    priority: n.priority,
    stage: n.stage_name,
    pinned: Boolean(n.is_pinned),
    reminderAt: n.has_reminder ? toMillis(n.reminder_datetime) : undefined,
    reminderStatus: n.reminder_status
  }));

  // Notes typed while moving the stage (the automatic "Moved to X" is not a note).
  ((lead?.stage_history || []) as any[]).forEach((h, i) => {
    const note = String(h?.note || '').trim();
    if (!note || /^moved to\b/i.test(note)) return;
    out.push({
      id: `stage_${i}`,
      source: 'stage',
      text: note,
      at: toMillis(h.changed_at),
      author: h.changed_by_name,
      stage: `${h.from_stage || '—'} → ${h.to_stage || '—'}`
    });
  });

  const enquiry = String(lead?.notes || '').trim();
  if (enquiry && enquiry !== String(lead?.requirement || '').trim()) {
    out.push({ id: 'enquiry', source: 'enquiry', text: enquiry, at: toMillis(lead?.created_at) });
  }
  const design = String(lead?.design_notes || '').trim();
  if (design) out.push({ id: 'design', source: 'design', text: design, at: toMillis(lead?.updated_at) || toMillis(lead?.created_at) });

  return out.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.at - a.at);
}

const when = (ms: number) =>
  ms
    ? new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    : '';

type Props = {
  notes: UnifiedNote[];
  draft: string;
  onDraft: (v: string) => void;
  category: string;
  onCategory: (v: string) => void;
  onAdd: (e: React.FormEvent) => void;
  adding: boolean;
  onTogglePin: (id: string, pinned: boolean) => void;
  onDelete: (id: string) => void;
  onOpenReminders: () => void;
  customerName: string;
};

export const LeadNotesTab: React.FC<Props> = ({
  notes, draft, onDraft, category, onCategory, onAdd, adding, onTogglePin, onDelete, onOpenReminders, customerName
}) => {
  const counts = useMemo(() => notes.length, [notes]);
  return (
    <div className="space-y-4">
      <form onSubmit={onAdd} className="rounded-card bg-paper shadow-card p-4 sm:p-5 space-y-3">
        <label className="block">
          <span className="sr-only">New note</span>
          <textarea
            className="min-h-[88px] w-full resize-y rounded-input bg-well/60 px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-secondary/60 ring-1 ring-inset ring-black/[0.06] outline-none focus:bg-paper focus:ring-2 focus:ring-primary/40"
            placeholder={`Call summary, what ${customerName.split(' ')[0] || 'the customer'} asked for, promises made…`}
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kind of note">
            {Object.entries(CATEGORY_LABEL).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={category === value}
                onClick={() => onCategory(value)}
                className={`h-8 rounded-btn px-3 text-xs font-semibold transition-colors ${
                  category === value ? 'bg-ink text-white' : 'bg-well text-secondary hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onOpenReminders} className="inline-flex h-9 items-center gap-1.5 rounded-btn px-3 text-xs font-semibold text-secondary hover:bg-well hover:text-ink">
              <Bell size={14} aria-hidden /> Reminder / voice note
            </button>
            <button
              type="submit"
              disabled={adding || !draft.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-primary px-5 text-sm font-bold text-white hover:bg-primary-dark disabled:opacity-50"
            >
              {adding && <Loader2 size={14} className="animate-spin" aria-hidden />} Add note
            </button>
          </div>
        </div>
      </form>

      <section className="rounded-card bg-paper shadow-card" aria-label="All notes">
        <header className="flex items-baseline justify-between gap-3 px-5 pt-4 pb-3 border-b border-black/[0.06]">
          <h2 className="text-sm font-bold text-ink">All notes</h2>
          <p className="text-xs text-secondary">
            {counts} · from this page, the pipeline board, stage moves and the enquiry
          </p>
        </header>
        {notes.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-secondary">No notes yet. Add what you learned on the last call.</p>
        ) : (
          <ul className="divide-y divide-black/[0.06]">
            {notes.map((n) => (
              <li key={n.id} className={`px-5 py-4 ${n.pinned ? 'bg-warning/[0.06]' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-secondary">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${n.source === 'note' ? 'bg-primary/10 text-primary-dark' : 'bg-well text-secondary'}`}>
                      {n.source === 'note' && n.category ? CATEGORY_LABEL[n.category] || n.category : SOURCE_LABEL[n.source]}
                    </span>
                    {n.author && <span className="font-semibold text-ink/80">{n.author}</span>}
                    {n.at > 0 && <span className="tabular-nums">{when(n.at)}</span>}
                    {n.stage && <span>· {n.stage}</span>}
                    {n.priority === 'high' && <span className="font-semibold text-red-700">· High priority</span>}
                  </p>
                  {n.source === 'note' && (
                    <span className="flex shrink-0 items-center">
                      <button
                        type="button"
                        onClick={() => onTogglePin(n.id, Boolean(n.pinned))}
                        className={`grid h-8 w-8 place-items-center rounded-full hover:bg-well ${n.pinned ? 'text-warning' : 'text-secondary hover:text-ink'}`}
                        aria-label={n.pinned ? 'Unpin note' : 'Pin note to top'}
                        title={n.pinned ? 'Unpin' : 'Pin to top'}
                      >
                        <Pin size={14} className={n.pinned ? 'fill-current' : ''} aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(n.id)}
                        className="grid h-8 w-8 place-items-center rounded-full text-secondary hover:bg-red-50 hover:text-red-700"
                        aria-label="Delete note"
                        title="Delete"
                      >
                        <Trash2 size={14} aria-hidden />
                      </button>
                    </span>
                  )}
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink [overflow-wrap:anywhere]">{n.text}</p>
                {n.reminderAt ? (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-primary-dark">
                    <Bell size={12} aria-hidden /> Reminder {when(n.reminderAt)}
                    <span className="font-normal text-secondary capitalize">· {n.reminderStatus || 'scheduled'}</span>
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
