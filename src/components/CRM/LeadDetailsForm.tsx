// Lead "Details" tab: every editable fact about the lead in one calm form,
// grouped the way a salesperson thinks (who, what, when, who owns it).
// One look, one save bar that only appears when something changed.
import React from 'react';
import { Loader2 } from 'lucide-react';

export type LeadDetailsValues = {
  name: string;
  company: string;
  phone: string;
  email: string;
  location: string;
  required_quantity: string;
  value: string;
  event_name: string;
  event_date: string;
  delivery_date: string;
  trophy_size: string;
  sales_person: string;
  design_person: string;
  tracking_number: string;
  source: string;
  campaign: string;
  owner_id: string;
  reason: string;
  next_follow_up_date: string;
  [key: string]: string;
};

type Props = {
  values: LeadDetailsValues;
  baseline: LeadDetailsValues;
  onChange: (next: LeadDetailsValues) => void;
  onSave: () => void;
  onDiscard: () => void;
  saving: boolean;
  /** Only admins can hand a lead to someone else. */
  canAssign: boolean;
  users: { id: string; name?: string; email?: string }[];
};

const inputClass =
  'h-10 w-full rounded-input bg-well/60 px-3 text-sm text-ink placeholder:text-secondary/60 ring-1 ring-inset ring-black/[0.06] outline-none transition-shadow focus:bg-paper focus:ring-2 focus:ring-primary/40';

const Field: React.FC<{ label: string; hint?: string; wide?: boolean; children: React.ReactNode }> = ({ label, hint, wide, children }) => (
  <label className={`block min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
    <span className="mb-1 block text-xs font-medium text-secondary">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-[11px] text-secondary/80">{hint}</span>}
  </label>
);

const Group: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="grid gap-x-6 gap-y-4 py-5 first:pt-0 last:pb-0 md:grid-cols-[180px_minmax(0,1fr)]">
    <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-secondary md:pt-6">{title}</h3>
    <div className="grid min-w-0 gap-x-4 gap-y-4 sm:grid-cols-2">{children}</div>
  </section>
);

export const LeadDetailsForm: React.FC<Props> = ({ values, baseline, onChange, onSave, onDiscard, saving, canAssign, users }) => {
  const set = (key: keyof LeadDetailsValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onChange({ ...values, [key]: e.target.value });
  const changed = Object.keys(values).filter((k) => (values[k] || '') !== (baseline[k] || ''));
  const dirty = changed.length > 0;

  return (
    <div className="rounded-card bg-paper shadow-card">
      <form
        className="divide-y divide-black/[0.06] px-5 py-5 sm:px-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty && !saving) onSave();
        }}
      >
        <Group title="Customer">
          <Field label="Name">
            <input className={inputClass} value={values.name} onChange={set('name')} placeholder="Customer full name" autoComplete="off" />
          </Field>
          <Field label="Company / organisation">
            <input className={inputClass} value={values.company} onChange={set('company')} placeholder="School, college, club…" autoComplete="off" />
          </Field>
          <Field label="Phone">
            <input className={`${inputClass} tabular-nums`} value={values.phone} onChange={set('phone')} inputMode="tel" placeholder="10-digit mobile" />
          </Field>
          <Field label="Email">
            <input className={inputClass} type="email" value={values.email} onChange={set('email')} placeholder="name@example.com" />
          </Field>
          <Field label="City" wide>
            <input className={inputClass} value={values.location} onChange={set('location')} placeholder="City, state" />
          </Field>
        </Group>

        <Group title="Order">
          <Field label="Quantity (pcs)">
            <input className={`${inputClass} tabular-nums`} type="number" min={0} value={values.required_quantity} onChange={set('required_quantity')} placeholder="e.g. 50" />
          </Field>
          <Field label="Order value (₹)">
            <input className={`${inputClass} tabular-nums`} type="number" min={0} value={values.value} onChange={set('value')} placeholder="e.g. 25000" />
          </Field>
          <Field label="Trophy type / size" wide>
            <input className={inputClass} value={values.trophy_size} onChange={set('trophy_size')} placeholder="e.g. 12-inch acrylic, wooden memento" />
          </Field>
          <Field label="Requirement notes" wide>
            <textarea
              className={`${inputClass} h-auto min-h-[84px] resize-y py-2 leading-relaxed`}
              value={values.reason}
              onChange={set('reason')}
              placeholder="What exactly the customer wants: designs, logo, engraving…"
            />
          </Field>
        </Group>

        <Group title="Event & delivery">
          <Field label="Event">
            <input className={inputClass} value={values.event_name} onChange={set('event_name')} placeholder="e.g. Annual Day" />
          </Field>
          <Field label="Event date">
            <input className={inputClass} value={values.event_date} onChange={set('event_date')} placeholder="e.g. 2027-01-15" />
          </Field>
          <Field label="Deliver by">
            <input className={inputClass} value={values.delivery_date} onChange={set('delivery_date')} placeholder="e.g. 2027-01-12" />
          </Field>
          <Field label="Courier tracking no.">
            <input className={`${inputClass} tabular-nums`} value={values.tracking_number} onChange={set('tracking_number')} placeholder="After dispatch" />
          </Field>
        </Group>

        <Group title="Owner & follow-up">
          {canAssign ? (
            <Field label="Salesperson">
              <select
                className={inputClass}
                value={values.owner_id}
                onChange={(e) => {
                  const user = users.find((u) => u.id === e.target.value);
                  onChange({ ...values, owner_id: e.target.value, sales_person: user ? user.name || user.email || '' : '' });
                }}
              >
                <option value="">Unassigned</option>
                {users
                  .filter((u) => u.name || u.email)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name || u.email}
                    </option>
                  ))}
              </select>
            </Field>
          ) : (
            <Field label="Salesperson">
              <p className="flex h-10 items-center text-sm text-ink">{values.sales_person || 'Unassigned'}</p>
            </Field>
          )}
          <Field label="Designer">
            <input className={inputClass} value={values.design_person} onChange={set('design_person')} placeholder="Who makes the artwork" />
          </Field>
          <Field label="Next follow-up">
            <input className={inputClass} type="date" value={values.next_follow_up_date} onChange={set('next_follow_up_date')} />
          </Field>
          <div className="hidden sm:block" aria-hidden />
          <Field label="Source">
            <input className={inputClass} value={values.source} onChange={set('source')} placeholder="WhatsApp, Meta ad, referral…" />
          </Field>
          <Field label="Campaign">
            <input className={inputClass} value={values.campaign} onChange={set('campaign')} placeholder="Ad or campaign name" />
          </Field>
        </Group>

        {/* Save bar: only when something changed, stays in view while editing. */}
        {dirty && (
          <div className="sticky bottom-3 z-10 !border-t-0 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-btn bg-ink px-4 py-2.5 text-white shadow-lg">
              <span className="text-sm">
                {changed.length === 1 ? '1 change' : `${changed.length} changes`} not saved
              </span>
              <span className="flex items-center gap-2">
                <button type="button" onClick={onDiscard} disabled={saving} className="h-9 rounded-btn px-4 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white">
                  Discard
                </button>
                <button type="submit" disabled={saving} className="inline-flex h-9 items-center gap-2 rounded-btn bg-primary px-5 text-sm font-bold text-white hover:bg-primary-dark disabled:opacity-70">
                  {saving && <Loader2 size={14} className="animate-spin" aria-hidden />}
                  Save
                </button>
              </span>
            </div>
          </div>
        )}
      </form>
    </div>
  );
};
