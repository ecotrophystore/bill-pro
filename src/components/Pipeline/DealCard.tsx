import { memo } from 'react';
import { AlarmClock, CalendarDays, Crown, MessageSquare } from 'lucide-react';
import type { Lead } from '../../types';
import {
  formatCountdown,
  formatQuantity,
  formatRupees,
  getEventCountdown,
  getNextAction,
} from '../../utils/dealSignals';
import { LeadSourceTag } from './LeadSourceTag';

interface DealCardProps {
  lead: Lead;
  isSelected: boolean;
  isDragging: boolean;
  onOpen: (lead: Lead) => void;
  onChat: (lead: Lead) => void;
  onDragStart: (lead: Lead, e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}

const DUE_STYLES = {
  overdue: 'text-error',
  today: 'text-tertiary',
  later: 'text-secondary',
  none: 'text-secondary/70',
} as const;

/**
 * Sales-board card. Shows only what a rep needs to decide "who next":
 * name, ₹ value, quantity, event countdown, and the next action with its due time.
 * Everything else lives in the side panel.
 */
function DealCardBase({ lead, isSelected, isDragging, onOpen, onChat, onDragStart, onDragEnd }: DealCardProps) {
  const next = getNextAction(lead);
  const countdown = getEventCountdown(lead);
  const qty = formatQuantity(lead.required_quantity);
  const value = formatRupees(lead.value);
  const isRepeat = lead.is_repeat_customer || lead.customer_lifecycle === 'repeat_customer';
  const eventSoon = countdown && countdown.days >= 0 && countdown.days <= 14;

  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      aria-label={`Open ${lead.name}`}
      aria-pressed={isSelected}
      onClick={() => onOpen(lead)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(lead);
        }
      }}
      onDragStart={(e) => onDragStart(lead, e)}
      onDragEnd={onDragEnd}
      className={`group relative rounded-xl bg-paper p-3 text-left cursor-pointer select-none outline-none
        transition-[box-shadow,transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]
        active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-primary/50
        ${isSelected ? 'shadow-card-hover' : 'shadow-card hover:shadow-card-hover'}
        ${isDragging ? 'opacity-40' : ''}`}
    >
      {/* Row 1 — who */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <span className="truncate text-[13px] font-bold leading-5 text-ink">{lead.name || 'Unnamed'}</span>
            {isRepeat && (
              <Crown size={12} className="shrink-0 fill-tertiary text-tertiary" aria-label="Repeat customer" />
            )}
          </div>
          {(lead.company || lead.event_name) && (
            <div className="truncate text-[11px] font-medium leading-4 text-secondary">
              {lead.company || lead.event_name}
            </div>
          )}
          <LeadSourceTag lead={lead} />
        </div>
        {lead.phone && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChat(lead);
            }}
            className="-mr-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-secondary/60 opacity-0 transition-opacity hover:bg-primary/10 hover:text-primary focus-visible:opacity-100 group-hover:opacity-100"
            title="Open WhatsApp chat"
            aria-label={`WhatsApp ${lead.name}`}
          >
            <MessageSquare size={14} />
          </button>
        )}
      </div>

      {/* Row 2 — how much */}
      <div className="mt-2 flex items-baseline gap-2 tabular-nums">
        <span className={`text-[15px] font-extrabold tracking-tight ${value ? 'text-ink' : 'text-secondary/50 text-[12px] font-semibold'}`}>
          {value || 'No value yet'}
        </span>
        {qty && <span className="text-[11px] font-semibold text-secondary">· {qty}</span>}
        {countdown && (
          <span
            className={`ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold ${
              countdown.days < 0
                ? 'text-secondary/70'
                : eventSoon
                  ? 'bg-tertiary/10 text-tertiary'
                  : 'text-secondary'
            }`}
            title={`${countdown.isDelivery ? 'Delivery' : 'Event'}: ${countdown.date.toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}`}
          >
            <CalendarDays size={11} className="shrink-0" />
            {countdown.isDelivery ? 'Delivery ' : 'Event '}
            {formatCountdown(countdown.days)}
          </span>
        )}
      </div>

      {/* Row 3 — what next */}
      <div className="mt-2.5 flex items-center gap-1.5 border-t border-ink/[0.06] pt-2 text-[11px] leading-4">
        {next.state === 'none' ? (
          <span className="font-semibold italic text-secondary/60">No next step set</span>
        ) : (
          <>
            <AlarmClock size={12} className={`shrink-0 ${DUE_STYLES[next.state]}`} />
            <span className="min-w-0 flex-1 truncate font-semibold text-ink/80" title={next.label}>
              {next.label}
            </span>
            <span className={`shrink-0 font-bold tabular-nums ${DUE_STYLES[next.state]}`}>{next.dueText}</span>
          </>
        )}
      </div>
    </div>
  );
}

export const DealCard = memo(DealCardBase);
