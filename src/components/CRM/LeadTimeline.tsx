// Lead "History" tab: one timeline, newest first, of everything that happened
// to this lead — created, stage moves, messages we sent automatically, notes,
// quotations, and system activity — instead of separate logs to piece together.
import React, { useMemo, useState } from 'react';
import { ArrowRight, Bot, FileText, Flag, MessageSquare, StickyNote, Activity } from 'lucide-react';
import { toMillis, type UnifiedNote } from './LeadNotesTab';

type Kind = 'created' | 'stage' | 'message' | 'note' | 'quotation' | 'activity';

type Event = {
  id: string;
  kind: Kind;
  at: number;
  title: React.ReactNode;
  body?: string;
  by?: string;
  status?: { label: string; ok: boolean };
};

const KIND: Record<Kind, { label: string; Icon: React.ElementType; dot: string }> = {
  created: { label: 'Created', Icon: Flag, dot: 'bg-ink text-white' },
  stage: { label: 'Stage moves', Icon: ArrowRight, dot: 'bg-primary text-white' },
  message: { label: 'Messages sent', Icon: Bot, dot: 'bg-[#EFE6D8] text-secondary' },
  note: { label: 'Notes', Icon: StickyNote, dot: 'bg-warning/20 text-[#8A5300]' },
  quotation: { label: 'Quotations', Icon: FileText, dot: 'bg-primary/15 text-primary-dark' },
  activity: { label: 'System', Icon: Activity, dot: 'bg-well text-secondary' }
};

type Props = {
  lead: any;
  notes: UnifiedNote[];
  quotations: any[];
  activities: any[];
};

const fmt = (ms: number) =>
  new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function buildLeadTimeline({ lead, notes, quotations, activities }: Props): Event[] {
  const ev: Event[] = [];
  const created = toMillis(lead?.created_at);
  if (created) ev.push({ id: 'created', kind: 'created', at: created, title: `Lead created${lead?.source ? ` · from ${lead.source}` : ''}` });

  ((lead?.stage_history || []) as any[]).forEach((h, i) => {
    const note = String(h?.note || '').trim();
    ev.push({
      id: `stage_${i}`,
      kind: 'stage',
      at: toMillis(h.changed_at),
      title: (
        <>
          {h.from_stage || '—'} <ArrowRight size={12} className="inline -mt-0.5 text-secondary" aria-hidden /> <strong>{h.to_stage || '—'}</strong>
        </>
      ),
      body: note && !/^moved to\b/i.test(note) ? note : undefined,
      by: h.changed_by_name
    });
  });

  ((lead?.notification_history || []) as any[]).forEach((n, i) => {
    ev.push({
      id: `msg_${n.id || i}`,
      kind: 'message',
      at: toMillis(n.sent_at),
      title: `Automatic ${/whats/i.test(String(n.channel)) ? 'WhatsApp' : /mail/i.test(String(n.channel)) ? 'email' : String(n.channel || 'message').toLowerCase()}${n.stage_name ? ` for “${n.stage_name}”` : ''}`,
      body: n.message,
      by: n.recipient ? `to ${n.recipient}` : undefined,
      status: n.status ? { label: n.error ? `${n.status} — ${n.error}` : n.status, ok: n.status === 'sent' || n.status === 'delivered' } : undefined
    });
  });

  notes
    .filter((n) => n.source === 'note')
    .forEach((n) => ev.push({ id: `note_${n.id}`, kind: 'note', at: n.at, title: 'Note added', body: n.text, by: n.author }));

  quotations.forEach((q) => {
    const total = Number(q.grand_total ?? q.total ?? q.total_amount ?? 0);
    ev.push({
      id: `q_${q.id}`,
      kind: 'quotation',
      at: toMillis(q.created_at) || toMillis(q.custom_date),
      title: `Quotation ${q.quotation_number || q.number || ''}${total ? ` · ₹${total.toLocaleString('en-IN')}` : ''}`.trim(),
      by: q.created_by_name || q.status
    });
  });

  activities.forEach((a) => ev.push({ id: `a_${a.id}`, kind: 'activity', at: toMillis(a.created_at), title: a.message || a.type, by: a.actor && a.actor !== 'system' ? a.actor : undefined }));

  return ev.filter((e) => e.at > 0).sort((a, b) => b.at - a.at);
}

export const LeadTimeline: React.FC<Props> = (props) => {
  const events = useMemo(() => buildLeadTimeline(props), [props]);
  const [filter, setFilter] = useState<Kind | 'all'>('all');
  const kinds = (Object.keys(KIND) as Kind[]).filter((k) => events.some((e) => e.kind === k));
  const shown = filter === 'all' ? events : events.filter((e) => e.kind === filter);

  return (
    <section className="rounded-card bg-paper shadow-card" aria-label="Lead history">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 pt-4 pb-3">
        <h2 className="text-sm font-bold text-ink">History</h2>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Show">
          {(['all', ...kinds] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={filter === k}
              onClick={() => setFilter(k)}
              className={`h-8 rounded-btn px-3 text-xs font-semibold transition-colors ${filter === k ? 'bg-ink text-white' : 'bg-well text-secondary hover:text-ink'}`}
            >
              {k === 'all' ? `All ${events.length}` : `${KIND[k].label} ${events.filter((e) => e.kind === k).length}`}
            </button>
          ))}
        </div>
      </header>
      {shown.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-secondary">Nothing recorded yet.</p>
      ) : (
        <ol className="relative px-5 py-4">
          <span className="absolute left-[35px] top-6 bottom-6 w-px bg-black/[0.08]" aria-hidden />
          {shown.map((e) => {
            const k = KIND[e.kind];
            const Icon = e.kind === 'message' ? MessageSquare : k.Icon;
            return (
              <li key={e.id} className="relative flex gap-3 py-2.5">
                <span className={`relative z-[1] grid h-8 w-8 shrink-0 place-items-center rounded-full ${k.dot}`} aria-hidden>
                  <Icon size={14} />
                </span>
                <div className="min-w-0 flex-1 pt-1">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="text-sm text-ink [overflow-wrap:anywhere]">{e.title}</span>
                    <span className="shrink-0 text-xs tabular-nums text-secondary">{fmt(e.at)}</span>
                  </p>
                  {(e.by || e.status) && (
                    <p className="mt-0.5 text-xs text-secondary">
                      {e.by}
                      {e.status && (
                        <span className={`${e.by ? 'ml-2' : ''} font-semibold ${e.status.ok ? 'text-primary-dark' : 'text-[#8A5300]'}`}>{e.status.label}</span>
                      )}
                    </p>
                  )}
                  {e.body && (
                    <p className="mt-1.5 line-clamp-4 whitespace-pre-wrap rounded-input bg-surface px-3 py-2 text-sm leading-relaxed text-ink/90 [overflow-wrap:anywhere]" title={e.body}>
                      {e.body}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};
