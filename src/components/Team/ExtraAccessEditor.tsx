// Extra access for one person on top of their team's level, e.g. a salesperson
// who may also approve invoices. Extras only ever add access.
import React from 'react';
import { Plus, X } from 'lucide-react';
import { LEVELS, LEVEL_LABEL, MODULES, type AccessLevel, type AccessOverrides, type ModuleId } from '../../config/accessModules';

export const ExtraAccessEditor: React.FC<{ value: AccessOverrides; onChange: (v: AccessOverrides) => void }> = ({ value, onChange }) => {
  const entries = Object.entries(value) as [ModuleId, AccessLevel][];
  const unused = MODULES.filter((m) => !(m.id in value));
  return (
    <div>
      <span className="mb-1 block text-xs font-bold text-primary-dark">Extra access (only for this person)</span>
      {entries.length === 0 && <p className="text-[11px] text-secondary">None. They get their team's access.</p>}
      <ul className="space-y-1.5">
        {entries.map(([m, lvl]) => (
          <li key={m} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-xs text-ink">{MODULES.find((x) => x.id === m)?.label || m}</span>
            <select value={lvl} onChange={(e) => onChange({ ...value, [m]: e.target.value as AccessLevel })} className="neo-input !py-1 !px-2 text-xs" aria-label={`Extra access level for ${m}`}>
              {LEVELS.filter((l) => l !== 'none').map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
            </select>
            <button type="button" onClick={() => { const c = { ...value }; delete c[m]; onChange(c); }} className="p-1 text-secondary hover:text-error" aria-label={`Remove extra access for ${m}`}><X size={14} /></button>
          </li>
        ))}
      </ul>
      {unused.length > 0 && (
        <label className="mt-2 flex items-center gap-2 text-xs text-secondary">
          <Plus size={13} aria-hidden />
          <select value="" onChange={(e) => e.target.value && onChange({ ...value, [e.target.value]: 'view' })} className="neo-input !py-1 !px-2 text-xs" aria-label="Add extra access">
            <option value="">Add a module…</option>
            {unused.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
      )}
    </div>
  );
};
