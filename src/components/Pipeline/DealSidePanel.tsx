import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  AlarmClock,
  CalendarDays,
  Crown,
  ExternalLink,
  MapPin,
  MessageSquare,
  Phone,
  Printer,
  StickyNote,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import type { Lead } from '../../types';
import {
  daysSinceCustomerReply,
  formatCountdown,
  formatQuantity,
  getEventCountdown,
  getNextAction,
} from '../../utils/dealSignals';

interface StageOption {
  id: string;
  label: string;
}

interface DealSidePanelProps {
  lead: Lead;
  stages: StageOption[];
  currentStageId: string;
  onClose: () => void;
  onMoveStage: (lead: Lead, stageId: string) => void;
  onChat: (lead: Lead) => void;
  onNotes: (lead: Lead) => void;
  onPrintJobCard: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-secondary/80">{label}</dt>
      <dd className="mt-0.5 truncate text-[13px] font-semibold text-ink">{children}</dd>
    </div>
  );
}

const DUE_TONE = {
  overdue: 'bg-error/10 text-error',
  today: 'bg-tertiary/10 text-tertiary',
  later: 'bg-primary/10 text-primary-dark',
  none: 'bg-ink/5 text-secondary',
} as const;

/** Right-hand deal panel: everything about one deal, without leaving the board. */
export function DealSidePanel({
  lead,
  stages,
  currentStageId,
  onClose,
  onMoveStage,
  onChat,
  onNotes,
  onPrintJobCard,
  onDelete,
}: DealSidePanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const next = getNextAction(lead);
  const countdown = getEventCountdown(lead);
  const silentDays = daysSinceCustomerReply(lead);
  const isRepeat = lead.is_repeat_customer || lead.customer_lifecycle === 'repeat_customer';
  const currentIndex = stages.findIndex((s) => s.id === currentStageId);
  const nextStage = currentIndex >= 0 ? stages[currentIndex + 1] : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    panelRef.current?.focus();
  }, [lead.id]);

  const requirement = lead.requirement || lead.summary || lead.notes;

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label={`Deal: ${lead.name}`}
      className="deal-panel-in fixed right-0 top-0 z-[45] flex h-full w-full max-w-[420px] flex-col bg-paper shadow-panel outline-none"
    >
      {/* Header */}
      <header className="flex items-start gap-3 border-b border-ink/[0.07] px-5 pb-4 pt-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-[18px] font-extrabold leading-6 tracking-tight text-ink">{lead.name || 'Unnamed'}</h2>
            {isRepeat && <Crown size={14} className="shrink-0 fill-tertiary text-tertiary" aria-label="Repeat customer" />}
          </div>
          {lead.company && <p className="truncate text-[12px] font-medium text-secondary">{lead.company}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <span className="rounded-md bg-primary/10 px-2 py-0.5 text-primary-dark">
              {stages[currentIndex]?.label || currentStageId}
            </span>
            {silentDays !== null && silentDays >= 3 && (
              <span className="rounded-md bg-tertiary/10 px-2 py-0.5 text-tertiary">No reply for {silentDays} days</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mr-2 -mt-1 grid h-9 w-9 place-items-center rounded-lg text-secondary transition-colors hover:bg-ink/5 hover:text-ink"
          aria-label="Close panel"
        >
          <X size={18} />
        </button>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {/* Contact actions */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onChat(lead)}
            disabled={!lead.phone}
            className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary text-[12px] font-bold text-white transition-[background-color,transform] hover:bg-primary-dark active:scale-[0.97] disabled:opacity-40"
          >
            <MessageSquare size={14} /> WhatsApp
          </button>
          <a
            href={lead.phone ? `tel:${lead.phone}` : undefined}
            aria-disabled={!lead.phone}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-lg bg-ink/[0.05] text-[12px] font-bold text-ink transition-[background-color,transform] hover:bg-ink/[0.09] active:scale-[0.97] ${!lead.phone ? 'pointer-events-none opacity-40' : ''}`}
          >
            <Phone size={14} /> Call
          </a>
          <button
            type="button"
            onClick={() => onNotes(lead)}
            className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-ink/[0.05] text-[12px] font-bold text-ink transition-[background-color,transform] hover:bg-ink/[0.09] active:scale-[0.97]"
          >
            <StickyNote size={14} /> Notes
          </button>
        </div>

        {/* Next step — the focal block */}
        <section className="rounded-xl bg-white/60 p-4 shadow-card">
          <div className="flex items-center justify-between">
            <h3 className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-secondary">Next step</h3>
            {next.state !== 'none' && (
              <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${DUE_TONE[next.state]}`}>
                {next.dueText}
              </span>
            )}
          </div>
          {next.state === 'none' ? (
            <p className="mt-1.5 text-[13px] font-medium text-secondary">No next step yet. Add a reminder so this deal doesn't go quiet.</p>
          ) : (
            <p className="mt-1.5 flex items-start gap-2 text-[14px] font-bold leading-5 text-ink">
              <AlarmClock size={15} className="mt-0.5 shrink-0 text-secondary" />
              <span>{next.label}</span>
            </p>
          )}
          <button
            type="button"
            onClick={() => onNotes(lead)}
            className="mt-3 text-[12px] font-bold text-primary hover:text-primary-dark"
          >
            {next.state === 'none' ? '+ Set a reminder' : 'Change or complete →'}
          </button>
        </section>

        {/* Facts */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          <Fact label="Value">
            <span className="tabular-nums">{lead.value ? `₹${Number(lead.value).toLocaleString('en-IN')}` : '—'}</span>
          </Fact>
          <Fact label="Quantity">{formatQuantity(lead.required_quantity) || '—'}</Fact>
          <Fact label={countdown?.isDelivery ? 'Delivery' : 'Event'}>
            {countdown ? (
              <span className="inline-flex items-center gap-1">
                <CalendarDays size={12} className="text-secondary" />
                {countdown.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                <span className={countdown.days >= 0 && countdown.days <= 14 ? 'text-tertiary' : 'text-secondary'}>
                  · {formatCountdown(countdown.days)}
                </span>
              </span>
            ) : (
              '—'
            )}
          </Fact>
          <Fact label="Event name">{lead.event_name || '—'}</Fact>
          <Fact label="Location">
            {lead.location || lead.delivery_location ? (
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} className="text-secondary" />
                {lead.location || lead.delivery_location}
              </span>
            ) : (
              '—'
            )}
          </Fact>
          <Fact label="Owner">
            <span className="inline-flex items-center gap-1">
              <UserRound size={12} className="text-secondary" />
              {lead.sales_person || 'Unassigned'}
            </span>
          </Fact>
          {(lead.trophy_type || lead.trophy_size) && (
            <Fact label="Product">{[lead.trophy_type, lead.trophy_size].filter(Boolean).join(' · ')}</Fact>
          )}
          <Fact label="Source">{lead.source_whatsapp_label || lead.source || '—'}</Fact>
        </dl>

        {/* What they asked for / last message */}
        {(requirement || lead.last_message) && (
          <section className="space-y-2">
            <h3 className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-secondary">What they asked</h3>
            {requirement && <p className="whitespace-pre-line text-[13px] leading-5 text-ink/85 line-clamp-6">{requirement}</p>}
            {lead.last_message && (
              <blockquote className="rounded-lg bg-ink/[0.04] px-3 py-2 text-[12.5px] leading-5 text-ink/80">
                “{lead.last_message}”
              </blockquote>
            )}
          </section>
        )}

        {/* Move */}
        <section className="space-y-2">
          <h3 className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-secondary">Move deal</h3>
          <div className="flex gap-2">
            {nextStage && (
              <button
                type="button"
                onClick={() => onMoveStage(lead, nextStage.id)}
                className="flex h-10 min-w-0 flex-1 items-center justify-center gap-1 truncate rounded-lg border border-primary/30 px-3 text-[12px] font-bold text-primary-dark transition-[background-color,transform] hover:bg-primary/10 active:scale-[0.97]"
                title={`Move to ${nextStage.label}`}
              >
                <span className="truncate">Next: {nextStage.label}</span>
              </button>
            )}
            <select
              aria-label={`Move ${lead.name} to stage`}
              value={currentStageId}
              onChange={(e) => onMoveStage(lead, e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-lg border border-ink/10 bg-white/70 px-2 text-[12px] font-semibold text-ink focus:border-primary focus:outline-none"
            >
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[11px] text-secondary">You'll see the customer message before anything is sent.</p>
        </section>
      </div>

      {/* Footer */}
      <footer className="flex items-center gap-2 border-t border-ink/[0.07] px-5 py-3">
        <Link
          to={`/leads/${lead.id}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12px] font-bold text-primary-dark hover:bg-primary/10"
        >
          <ExternalLink size={13} /> Full profile
        </Link>
        <button
          type="button"
          onClick={() => onPrintJobCard(lead)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12px] font-bold text-secondary hover:bg-ink/5 hover:text-ink"
        >
          <Printer size={13} /> Job card
        </button>
        <button
          type="button"
          onClick={() => onDelete(lead)}
          className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12px] font-bold text-secondary hover:bg-error/10 hover:text-error"
        >
          <Trash2 size={13} /> Delete
        </button>
      </footer>
    </aside>
  );
}
