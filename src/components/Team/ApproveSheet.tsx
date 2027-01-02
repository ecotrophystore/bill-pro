// Approving a sign-up in one place: tap their team, see exactly what that team
// can open, and (admin only) tap a higher level to give this person extra access.
import { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { ROLE_META } from '../../config/roleAccess';
import { LEVELS, LEVEL_LABEL, MODULES, levelFor, type AccessLevel, type AccessOverrides, type ModuleId } from '../../config/accessModules';
import { useAccess } from '../../contexts/AccessContext';
import type { User, UserRole } from '../../types';

const TEAMS: UserRole[] = ['sales', 'marketing', 'design', 'production', 'accounts', 'hr', 'admin'];
const RANK: Record<AccessLevel, number> = { none: 0, view: 1, edit: 2, approve: 3 };
const SHORT: Record<AccessLevel, string> = { none: 'None', view: 'View', edit: 'Edit', approve: 'Approve' };

export function ApproveSheet({ person, isAdmin, saving, onApprove, onClose }: {
  person: User;
  isAdmin: boolean;
  saving: boolean;
  onApprove: (role: UserRole, extras: AccessOverrides) => void;
  onClose: () => void;
}) {
  const { matrix } = useAccess();
  const [role, setRole] = useState<UserRole>('sales');
  const [extras, setExtras] = useState<AccessOverrides>({});
  const teams = TEAMS.filter((r) => isAdmin || r !== 'admin');

  const groups = useMemo(() => {
    const out: { group: string; mods: typeof MODULES }[] = [];
    MODULES.forEach((m) => {
      const g = out.find((x) => x.group === m.group);
      if (g) g.mods.push(m); else out.push({ group: m.group, mods: [m] });
    });
    return out;
  }, []);

  const pickLevel = (id: ModuleId, base: AccessLevel, lvl: AccessLevel) => {
    setExtras((e) => {
      const next = { ...e };
      if (RANK[lvl] <= RANK[base]) delete next[id]; else next[id] = lvl;
      return next;
    });
  };
  const extraCount = Object.keys(extras).length;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Approve ${person.name}`}>
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 cursor-default" />
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-card bg-paper shadow-card-hover sm:rounded-card">
        <header className="flex items-start gap-3 border-b border-black/5 p-5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-secondary">Approve access</p>
            <h2 className="truncate text-xl font-bold text-primary-dark">{person.name}</h2>
            {[person.phone, person.personal_email, person.company_email].filter(Boolean).map((v) => (
              <p key={v} className="truncate text-sm text-secondary" title={v}>{v}</p>
            ))}
          </div>
          <button onClick={onClose} aria-label="Close" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-well"><X size={18} /></button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          <section>
            <h3 className="mb-2 text-sm font-bold text-primary-dark">1. Which team?</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {teams.map((r) => {
                const on = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => { setRole(r); setExtras({}); }}
                    aria-pressed={on}
                    className={`min-h-[76px] rounded-card p-3 text-left transition-transform active:scale-[0.97] ${on ? 'bg-primary text-white shadow-card' : 'bg-well text-ink hover:bg-surface'}`}
                  >
                    <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                      {ROLE_META[r].label.replace(' (HR)', '')}
                      {on && <Check size={16} aria-hidden />}
                    </span>
                    <span className={`mt-1 block overflow-hidden text-xs [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] ${on ? 'text-white/80' : 'text-secondary'}`}>{ROLE_META[r].description}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {role !== 'admin' && (
            <section>
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-bold text-primary-dark">2. What they can open</h3>
                <span className="text-xs text-secondary">{isAdmin ? 'Tap a higher level to give extra access' : 'Set by the team'}</span>
              </div>
              <div className="space-y-4">
                {groups.map((g) => (
                  <div key={g.group}>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-secondary">{g.group}</p>
                    <ul className="divide-y divide-black/5 rounded-card bg-well">
                      {g.mods.map((m) => {
                        const base = levelFor(m.id, role, matrix);
                        const now = levelFor(m.id, role, matrix, extras);
                        const isExtra = m.id in extras;
                        return (
                          <li key={m.id} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-ink">
                                {m.label}
                                {isExtra && <span className="ml-2 rounded-full bg-tertiary/15 px-2 py-0.5 text-[11px] font-semibold text-tertiary">Extra</span>}
                              </p>
                              <p className="truncate text-xs text-secondary" title={m.hint}>{m.hint}</p>
                            </div>
                            <div className="flex shrink-0 rounded-btn bg-paper p-0.5" role="radiogroup" aria-label={`${m.label} access`}>
                              {LEVELS.map((l) => {
                                const sel = now === l;
                                const below = RANK[l] < RANK[base];
                                return (
                                  <button
                                    key={l}
                                    type="button"
                                    role="radio"
                                    aria-checked={sel}
                                    title={LEVEL_LABEL[l]}
                                    disabled={!isAdmin || below}
                                    onClick={() => pickLevel(m.id, base, l)}
                                    className={`h-9 min-w-[56px] rounded-btn px-2 text-xs font-semibold transition-colors ${sel ? (isExtra ? 'bg-tertiary text-white' : 'bg-primary text-white') : below ? 'text-secondary/40' : 'text-secondary hover:text-ink'} disabled:cursor-default`}
                                  >
                                    {SHORT[l]}
                                  </button>
                                );
                              })}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <footer className="flex items-center gap-3 border-t border-black/5 p-4">
          <p className="min-w-0 flex-1 text-xs text-secondary">
            {role === 'admin' ? 'Admins can open and change everything.' : extraCount ? `${extraCount} extra ${extraCount === 1 ? 'access' : 'accesses'} on top of the team` : 'Team access only'}
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={() => onApprove(role, extras)}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-btn bg-primary px-5 text-sm font-semibold text-white transition-transform hover:bg-primary-dark active:scale-[0.97] disabled:opacity-60"
          >
            <Check size={16} /> {saving ? 'Saving…' : `Add to ${ROLE_META[role].label.replace(' (HR)', '')}`}
          </button>
        </footer>
      </div>
    </div>
  );
}
