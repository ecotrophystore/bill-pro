// Record-page layout for a lead, in the style of the big CRMs: a compact
// header with the key fields, a stage path with what to do now, and a side
// column with the next step and the facts about the order.
import React from 'react';
import { Link } from 'react-router-dom';
import { Building, Check, ChevronRight, MessageSquare, Phone, CalendarClock, Award, Sparkles, Loader2, ExternalLink } from 'lucide-react';

export interface PathStage {
  id: string;
  label: string;
}

/* ---------- Header ---------- */

interface HeaderProps {
  name: string;
  company?: string;
  pipelineName: string;
  createdLabel: string;
  phone?: string;
  onOpenChat: () => void;
  highlights: { label: string; value: React.ReactNode }[];
  actions: React.ReactNode;
}

export const LeadRecordHeader: React.FC<HeaderProps> = ({
  name,
  company,
  pipelineName,
  createdLabel,
  phone,
  onOpenChat,
  highlights,
  actions
}) => (
  <header className="rounded-card bg-paper shadow-card">
    <div className="flex items-start justify-between gap-4 flex-wrap px-5 pt-5 pb-4">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-secondary">
          Lead · {pipelineName}
        </p>
        <h1 className="mt-1 text-[22px] leading-tight font-bold tracking-tight text-ink [overflow-wrap:anywhere]">{name}</h1>
        {company && (
          <p className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-ink/80">
            <Building size={14} aria-hidden className="mt-[3px] shrink-0 text-secondary" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{company}</span>
          </p>
        )}
        <p className="mt-0.5 text-xs text-secondary">Created {createdLabel}</p>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        {phone && (
          <>
            <a
              href={`tel:${phone}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-surface px-3.5 text-xs font-bold text-ink shadow-card hover:bg-well transition-colors"
            >
              <Phone size={14} aria-hidden /> Call
            </a>
            <button
              type="button"
              onClick={onOpenChat}
              className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-surface px-3.5 text-xs font-bold text-ink shadow-card hover:bg-well transition-colors"
            >
              <MessageSquare size={14} aria-hidden /> WhatsApp
            </button>
          </>
        )}
        {actions}
      </div>
    </div>
    {/* Highlights: the five facts everyone asks about, in one row. */}
    <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border-t border-black/[0.06]">
      {highlights.map((h, i) => (
        <div
          key={h.label}
          className={`min-w-0 px-5 py-3 ${i > 0 ? 'lg:border-l border-black/[0.06]' : ''}`}
        >
          <dt className="text-[11px] font-semibold text-secondary">{h.label}</dt>
          <dd className="mt-0.5 text-sm font-semibold text-ink truncate tabular-nums" title={typeof h.value === 'string' ? h.value : undefined}>
            {h.value}
          </dd>
        </div>
      ))}
    </dl>
  </header>
);

/* ---------- Stage path ---------- */

interface PathProps {
  stages: PathStage[];
  currentId: string;
  onSelect: (stageId: string) => void;
  guidance?: { objective: string; next?: string };
}

const CLOSING_WORDS = /\b(completed?|lost|cancell?ed|cancel|not ?now|won|closed|delivered|rejected|dropped)\b/;
const isClosing = (s: PathStage) => CLOSING_WORDS.test(`${s.id} ${s.label}`.toLowerCase().replace(/[^a-z0-9]+/g, ' '));
const isWin = (s: PathStage) => /\b(completed?|won|delivered)\b/.test(`${s.id} ${s.label}`.toLowerCase().replace(/[^a-z0-9]+/g, ' '));

export const LeadStagePath: React.FC<PathProps> = ({ stages, currentId, onSelect, guidance }) => {
  // Working stages form the path; closing stages (Completed, Lost, Not now)
  // are outcomes, shown apart at the end, never "passed through".
  const working = stages.filter((s) => !isClosing(s));
  const closing = stages.filter(isClosing);
  const current = stages.find((s) => s.id === currentId) || working[0];
  const closedAs = current && isClosing(current) ? current : null;
  const workingIndex = closedAs ? (isWin(closedAs) ? working.length : -1) : Math.max(0, working.findIndex((s) => s.id === current?.id));
  const next = closedAs ? undefined : working[workingIndex + 1];

  return (
    <section className="rounded-card bg-paper shadow-card px-4 py-4" aria-label="Lead stage">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-stretch lg:gap-3">
        <ol className="flex w-full lg:flex-1 min-w-0 overflow-x-auto gap-1 pb-1 [scrollbar-width:thin]">
          {working.map((s, i) => {
            const done = i < workingIndex;
            const isCurrent = !closedAs && i === workingIndex;
            return (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  aria-current={isCurrent ? 'step' : undefined}
                  title={s.label}
                  className={`h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap transition-colors
                    ${i === 0
                      ? '[clip-path:polygon(0_0,calc(100%-10px)_0,100%_50%,calc(100%-10px)_100%,0_100%)] rounded-l-btn'
                      : '[clip-path:polygon(0_0,calc(100%-10px)_0,100%_50%,calc(100%-10px)_100%,0_100%,10px_50%)]'}
                    ${isCurrent
                      ? 'bg-primary text-white'
                      : done
                        ? 'bg-primary/15 text-primary-dark hover:bg-primary/25'
                        : 'bg-well text-secondary hover:bg-[#E4D8C8]'}`}
                >
                  {done && <Check size={12} aria-hidden />}
                  <span className="pl-1.5">{s.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
        {closing.length > 0 && (
          <div className="shrink-0 flex items-center gap-1 overflow-x-auto lg:pl-3 lg:border-l border-black/[0.08]" role="group" aria-label="Close the lead">
            {closing.map((s) => {
              const active = closedAs?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelect(s.id)}
                  aria-pressed={active}
                  className={`h-9 rounded-btn px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                    active
                      ? isWin(s)
                        ? 'bg-success text-white'
                        : 'bg-ink text-white'
                      : 'text-secondary hover:bg-well hover:text-ink'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        )}
        {next && (
          <button
            type="button"
            onClick={() => onSelect(next.id)}
            className="shrink-0 hidden xl:inline-flex h-9 items-center gap-1 rounded-btn bg-primary px-4 text-xs font-bold text-white hover:bg-primary-dark transition-colors"
            title={`Move to ${next.label}`}
          >
            Next: {next.label} <ChevronRight size={14} aria-hidden />
          </button>
        )}
      </div>
      {/* Guidance for this stage: what a good salesperson does right now. */}
      <div className="mt-3 rounded-input bg-surface px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-secondary">
          {closedAs ? `Closed: ${closedAs.label}` : `Now: ${current?.label || 'New enquiry'}`}
        </p>
        <p className="mt-1 text-sm text-ink leading-relaxed [text-wrap:pretty]">
          {closedAs
            ? isWin(closedAs)
              ? 'This order is done. Ask for a review or a repeat order when the time is right.'
              : 'This lead is closed. If the customer comes back, pick a stage above to reopen it.'
            : guidance?.objective || 'Talk to the customer, note what they need, and set the next follow-up date.'}
        </p>
        {!closedAs && guidance?.next && (
          <p className="mt-1 text-xs text-secondary">
            <span className="font-semibold text-primary-dark">Next step:</span> {guidance.next}
          </p>
        )}
      </div>
    </section>
  );
};

/* ---------- Side column ---------- */

const Card: React.FC<{ title: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, action, children }) => (
  <section className="rounded-card bg-paper shadow-card">
    <div className="flex items-center justify-between gap-2 px-4 pt-4">
      <h2 className="text-[13px] font-bold text-ink">{title}</h2>
      {action}
    </div>
    <div className="px-4 pb-4 pt-2">{children}</div>
  </section>
);

const Fact: React.FC<{ label: string; value?: React.ReactNode }> = ({ label, value }) =>
  value ? (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-xs text-secondary shrink-0">{label}</dt>
      <dd className="text-xs font-semibold text-ink text-right min-w-0 [overflow-wrap:anywhere]">{value}</dd>
    </div>
  ) : null;

interface SidebarProps {
  followUp: { date?: string; reason?: string; overdue: boolean };
  onOpenNotes: () => void;
  onEditDetails: () => void;
  requirement?: string;
  qualification?: string;
  suggestedReply?: string;
  facts: { label: string; value?: React.ReactNode }[];
  badges: React.ReactNode[];
  auditScore?: number;
  onOpenAudit: () => void;
  company?: { name: string; description?: string; website?: string; logo?: string; enriched: boolean };
  onEnrich?: () => void;
  enriching?: boolean;
  quotations: { id: string; label: string; amount?: string; href: string }[];
  newQuotationHref: string;
}

export const LeadSidebar: React.FC<SidebarProps> = ({
  followUp,
  onOpenNotes,
  onEditDetails,
  requirement,
  qualification,
  suggestedReply,
  facts,
  badges,
  auditScore,
  onOpenAudit,
  company,
  onEnrich,
  enriching,
  quotations,
  newQuotationHref
}) => (
  <aside className="space-y-4 min-w-0">
    <Card title="Next step">
      {followUp.date ? (
        <div className={`flex items-start gap-2.5 rounded-input px-3 py-2.5 ${followUp.overdue ? 'bg-warning/15' : 'bg-surface'}`}>
          <CalendarClock size={16} className={`mt-0.5 shrink-0 ${followUp.overdue ? 'text-[#8A5300]' : 'text-primary'}`} aria-hidden />
          <div className="min-w-0">
            <p className={`text-sm font-bold ${followUp.overdue ? 'text-[#8A5300]' : 'text-ink'}`}>
              {followUp.overdue ? 'Overdue · ' : ''}Follow up {followUp.date}
            </p>
            {followUp.reason && <p className="text-xs text-secondary mt-0.5 [overflow-wrap:anywhere]">{followUp.reason}</p>}
          </div>
        </div>
      ) : (
        <p className="text-sm text-secondary">No follow-up set.</p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onEditDetails} className="flex-1 h-9 rounded-btn bg-surface text-xs font-bold text-ink shadow-card hover:bg-well transition-colors">
          {followUp.date ? 'Change date' : 'Set follow-up'}
        </button>
        <button type="button" onClick={onOpenNotes} className="flex-1 h-9 rounded-btn bg-surface text-xs font-bold text-ink shadow-card hover:bg-well transition-colors">
          Add note
        </button>
      </div>
    </Card>

    {(requirement || suggestedReply) && (
      <Card
        title="What they want"
        action={qualification ? <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary-dark">{qualification}</span> : undefined}
      >
        {requirement && <p className="text-sm text-ink leading-relaxed [overflow-wrap:anywhere] line-clamp-6">{requirement}</p>}
        {suggestedReply && (
          <details className="mt-2 group">
            <summary className="cursor-pointer text-xs font-semibold text-primary-dark inline-flex items-center gap-1">
              <Sparkles size={12} aria-hidden /> Suggested reply
            </summary>
            <p className="mt-1.5 text-xs text-secondary whitespace-pre-wrap [overflow-wrap:anywhere]">{suggestedReply}</p>
          </details>
        )}
      </Card>
    )}

    <Card
      title="Order details"
      action={<button type="button" onClick={onEditDetails} className="text-xs font-semibold text-primary-dark hover:underline">Edit</button>}
    >
      <dl className="divide-y divide-black/[0.05]">
        {facts.map((f) => (
          <Fact key={f.label} label={f.label} value={f.value} />
        ))}
      </dl>
      {(badges.length > 0 || auditScore !== undefined) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {badges}
          {auditScore !== undefined && (
            <button
              type="button"
              onClick={onOpenAudit}
              className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11px] font-bold text-primary-dark hover:bg-well"
            >
              <Award size={12} aria-hidden /> Sales audit {auditScore}/100
            </button>
          )}
        </div>
      )}
    </Card>

    <Card
      title={`Quotations${quotations.length ? ` (${quotations.length})` : ''}`}
      action={<Link to={newQuotationHref} className="text-xs font-semibold text-primary-dark hover:underline">New</Link>}
    >
      {quotations.length === 0 ? (
        <p className="text-sm text-secondary">No quotation yet.</p>
      ) : (
        <ul className="divide-y divide-black/[0.05]">
          {quotations.slice(0, 4).map((q) => (
            <li key={q.id}>
              <Link to={q.href} className="flex items-baseline justify-between gap-3 py-1.5 text-xs hover:text-primary-dark">
                <span className="font-semibold text-ink truncate">{q.label}</span>
                {q.amount && <span className="tabular-nums text-secondary shrink-0">{q.amount}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>

    {company && (
      <Card
        title="Company"
        action={
          onEnrich ? (
            <button type="button" onClick={onEnrich} disabled={enriching} className="inline-flex items-center gap-1 text-xs font-semibold text-primary-dark hover:underline disabled:opacity-50">
              {enriching ? <Loader2 size={12} className="animate-spin" aria-hidden /> : <Sparkles size={12} aria-hidden />}
              {company.enriched ? 'Refresh' : 'Look up'}
            </button>
          ) : undefined
        }
      >
        <div className="flex gap-3">
          {company.logo && (
            <img src={company.logo} alt="" className="h-10 w-10 shrink-0 rounded-input bg-white object-contain p-1 outline outline-1 -outline-offset-1 outline-black/10" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink [overflow-wrap:anywhere]">{company.name}</p>
            {company.description && <p className="mt-0.5 text-xs text-secondary line-clamp-3">{company.description}</p>}
            {company.website && (
              <a href={company.website} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary-dark hover:underline">
                <ExternalLink size={12} aria-hidden /> Website
              </a>
            )}
          </div>
        </div>
      </Card>
    )}
  </aside>
);
