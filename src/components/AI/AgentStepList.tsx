import React, { useState } from 'react';
import { Check, ChevronDown, ChevronRight, CircleAlert, Hourglass, Loader2, Undo2, X } from 'lucide-react';
import type { AgentStepView } from '../../services/billProAgentClient';

/** What the Bill Pro agent did for one reply: lookups, changes (with Undo), and waiting approvals. */
export const AgentStepList: React.FC<{
    steps: AgentStepView[];
    working: boolean;
    onUndo: (stepId: string) => void;
}> = ({ steps, working, onUndo }) => {
    const [open, setOpen] = useState(false);
    const expanded = working || open;
    const changes = steps.filter(s => s.undoId).length;

    return (
        <div className="rounded-lg border border-primary/15 bg-white/50 text-[11px]">
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                className="w-full flex items-center gap-1.5 px-2 py-1.5 text-secondary hover:text-primary-dark"
            >
                {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                <span className="font-semibold">
                    {working ? 'Working…' : `${steps.length} step${steps.length === 1 ? '' : 's'}${changes ? ` · ${changes} change${changes === 1 ? '' : 's'}` : ''}`}
                </span>
            </button>
            {expanded && (
                <ul className="px-2 pb-1.5 space-y-1">
                    {steps.map(step => (
                        <li key={step.id} className="flex items-start gap-1.5">
                            <span className="mt-[1px] shrink-0">
                                {step.status === 'running' && <Loader2 className="w-3 h-3 animate-spin text-primary" />}
                                {step.status === 'done' && <Check className="w-3 h-3 text-success" />}
                                {step.status === 'error' && <CircleAlert className="w-3 h-3 text-error" />}
                                {step.status === 'awaiting_approval' && <Hourglass className="w-3 h-3 text-warning" />}
                                {step.status === 'denied' && <X className="w-3 h-3 text-secondary" />}
                            </span>
                            <span className={`flex-1 ${step.undone ? 'line-through text-secondary' : 'text-primary-dark'}`}>{step.label}</span>
                            {step.undoId && !working && (
                                step.undone ? (
                                    <span className="text-secondary shrink-0">Undone</span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => onUndo(step.id)}
                                        className="shrink-0 inline-flex items-center gap-0.5 text-primary hover:underline"
                                        title="Undo this change"
                                    >
                                        <Undo2 className="w-3 h-3" /> Undo
                                    </button>
                                )
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};
