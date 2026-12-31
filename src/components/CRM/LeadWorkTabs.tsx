// Artwork brief and Production tabs, in the same calm style as Details:
// one card per job, facts as a plain list, missing facts said plainly,
// one main button per card. No numbered parameters, no repeated contact info.
import React from 'react';
import { Pencil, Printer, Plus, ExternalLink } from 'lucide-react';

export type Fact = { label: string; value?: React.ReactNode; tone?: 'ok' | 'warn' };

const isEmpty = (v: React.ReactNode) => v === undefined || v === null || v === '' || v === false;

export const Card: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, action, children }) => (
  <section className="rounded-card bg-paper shadow-card">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 pt-4 pb-3">
      <div className="min-w-0">
        <h2 className="text-sm font-bold text-ink">{title}</h2>
        {subtitle && <p className="text-xs text-secondary">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </header>
    <div className="px-5 py-4">{children}</div>
  </section>
);

export const PrimaryButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className = '', ...p }) => (
  <button type="button" {...p} className={`inline-flex h-9 items-center gap-1.5 rounded-btn bg-primary px-4 text-xs font-bold text-white hover:bg-primary-dark disabled:opacity-50 ${className}`} />
);

export const QuietButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className = '', ...p }) => (
  <button type="button" {...p} className={`inline-flex h-9 items-center gap-1.5 rounded-btn px-3 text-xs font-semibold text-secondary hover:bg-well hover:text-ink ${className}`} />
);

/** Two-column list of facts; empty ones collapse into one "Not filled yet" line. */
export const FactList: React.FC<{ facts: Fact[]; emptyHint?: string }> = ({ facts, emptyHint }) => {
  const filled = facts.filter((f) => !isEmpty(f.value));
  const missing = facts.filter((f) => isEmpty(f.value)).map((f) => f.label);
  return (
    <div className="space-y-3">
      {filled.length > 0 && (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {filled.map((f) => (
            <div key={f.label} className="min-w-0">
              <dt className="text-xs text-secondary">{f.label}</dt>
              <dd
                className={`mt-0.5 text-sm [overflow-wrap:anywhere] ${
                  f.tone === 'warn' ? 'font-semibold text-[#8A5300]' : f.tone === 'ok' ? 'font-semibold text-primary-dark' : 'text-ink'
                }`}
              >
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {missing.length > 0 && (
        <p className="rounded-input bg-surface px-3 py-2 text-xs text-secondary">
          <span className="font-semibold text-ink/80">Not filled yet:</span> {missing.join(', ')}
          {emptyHint ? ` · ${emptyHint}` : ''}
        </p>
      )}
    </div>
  );
};

const pretty = (v?: string) => (v ? v.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : undefined);

/* ---------- Artwork: the design brief ---------- */

export const LeadDesignBrief: React.FC<{
  lead: any;
  onEdit: () => void;
  onPrint: () => void;
  designPipelineHref?: string;
}> = ({ lead, onEdit, onPrint, designPipelineHref }) => (
  <Card
    title="Design brief"
    subtitle={`Designer: ${lead.design_person || 'not assigned'}`}
    action={
      <>
        <QuietButton onClick={onPrint}>
          <Printer size={14} aria-hidden /> Print
        </QuietButton>
        {designPipelineHref && (
          <a href={designPipelineHref} className="inline-flex h-9 items-center gap-1.5 rounded-btn px-3 text-xs font-semibold text-secondary hover:bg-well hover:text-ink">
            <ExternalLink size={14} aria-hidden /> Design board
          </a>
        )}
        <PrimaryButton onClick={onEdit}>
          <Pencil size={14} aria-hidden /> Edit brief
        </PrimaryButton>
      </>
    }
  >
    <FactList
      emptyHint="Edit brief to add them"
      facts={[
        { label: 'Size', value: lead.trophy_size },
        { label: 'Shape', value: lead.shapes || lead.trophy_type },
        { label: 'Material', value: lead.material },
        { label: 'Theme / occasion', value: lead.theme || lead.event_name },
        { label: 'Quantity', value: lead.required_quantity ? `${lead.required_quantity} pcs` : undefined },
        { label: 'Brand colours', value: lead.brand_colors },
        { label: 'Design due', value: lead.design_deadline, tone: 'warn' },
        { label: 'Event date', value: lead.event_date },
        {
          label: 'What to design',
          value: lead.concept || lead.concept_notes || lead.design_notes ? (
            <span className="whitespace-pre-wrap">{lead.concept || lead.concept_notes || lead.design_notes}</span>
          ) : undefined
        },
        { label: 'Variants', value: lead.model_variants }
      ]}
    />
  </Card>
);

/* ---------- Production ---------- */

type Stage = { id: string; name: string; target_quantity: number; completed_quantity: number };

export const LeadProductionPanel: React.FC<{
  lead: any;
  formatDate: (v: any) => string;
  onRecordProgress: () => void;
  onEditSpecs: () => void;
  onPrint: () => void;
}> = ({ lead, formatDate, onRecordProgress, onEditSpecs, onPrint }) => {
  const pct = Math.max(0, Math.min(100, Number(lead.production_overall_progress) || 0));
  const stages: Stage[] = Array.isArray(lead.production_batch_stages) ? lead.production_batch_stages : [];
  const qty = Number(lead.required_quantity) || 0;
  const stock = lead.materials_stock_status as string | undefined;
  const proto = lead.prototype_status as string | undefined;
  const due = lead.production_deadline || lead.delivery_date;

  return (
    <div className="space-y-4">
      <Card
        title="Progress"
        subtitle={qty ? `${qty} pcs to make` : 'Quantity not set yet'}
        action={
          <PrimaryButton onClick={onRecordProgress}>
            <Plus size={14} aria-hidden /> Record pieces done
          </PrimaryButton>
        }
      >
        <div className="flex items-end justify-between gap-4">
          <p className="text-3xl font-bold tabular-nums text-ink">
            {pct}%<span className="ml-2 text-sm font-medium text-secondary">done</span>
          </p>
          {due && <p className="text-sm text-secondary">Due <span className="font-semibold text-ink">{formatDate(due)}</span></p>}
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-well" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
        {stages.length > 0 ? (
          <ul className="mt-4 divide-y divide-black/[0.06]">
            {stages.map((s) => {
              const sp = s.target_quantity > 0 ? Math.min(100, Math.round((s.completed_quantity / s.target_quantity) * 100)) : 0;
              return (
                <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_160px_auto]">
                  <span className="truncate text-sm text-ink" title={s.name}>{s.name}</span>
                  <span className="order-3 col-span-2 h-1.5 overflow-hidden rounded-full bg-well sm:order-none sm:col-span-1">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${sp}%` }} />
                  </span>
                  <span className="text-xs tabular-nums text-secondary">
                    {s.completed_quantity}/{s.target_quantity}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-xs text-secondary">No steps logged yet. Use “Record pieces done” after each day’s work.</p>
        )}
      </Card>

      <Card
        title="What the factory needs"
        action={
          <>
            <QuietButton onClick={onPrint}>
              <Printer size={14} aria-hidden /> Print checklist
            </QuietButton>
            <PrimaryButton onClick={onEditSpecs}>
              <Pencil size={14} aria-hidden /> Edit
            </PrimaryButton>
          </>
        }
      >
        <FactList
          emptyHint="Edit to add them before production starts"
          facts={[
            { label: 'Trophy size', value: lead.trophy_size },
            { label: 'Materials', value: lead.trophy_materials_used || lead.material },
            {
              label: 'Material stock',
              value: pretty(stock),
              tone: stock === 'in_stock' ? 'ok' : stock ? 'warn' : undefined
            },
            { label: 'To buy', value: lead.materials_to_buy },
            { label: 'Single box', value: lead.single_box_size },
            { label: 'Master carton', value: lead.master_box_size },
            { label: 'Sample', value: pretty(proto), tone: proto === 'client_approved' || proto === 'sample_ready' ? 'ok' : proto && proto !== 'not_required' ? 'warn' : undefined },
            { label: 'Sample notes', value: lead.prototype_notes },
            { label: 'Send by', value: pretty(lead.delivery_mode) },
            { label: 'Deliver to', value: lead.delivery_location || lead.location },
            { label: 'Transport notes', value: lead.delivery_details }
          ]}
        />
        {lead.prototype_photo_url && (
          <a href={lead.prototype_photo_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block overflow-hidden rounded-input ring-1 ring-black/10">
            <img src={lead.prototype_photo_url} alt="Sample photo" className="h-20 w-20 object-cover" />
          </a>
        )}
      </Card>
    </div>
  );
};
