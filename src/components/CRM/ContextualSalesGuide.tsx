import React, { useState, useEffect } from 'react';
import { Copy, Check, ChevronDown, ChevronUp, CheckCircle2, RotateCcw } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import type { Lead, ProsperStepStatus } from '../../types';
import {
  getStagePlaybook,
  generateContextualProbingQuestions,
  generateSemanticFallbackQuestions,
  isGenericPlaceholderQuestions,
} from '../../utils/salesIntelligenceEngine';

interface ContextualSalesGuideProps {
  lead: Lead;
  messages?: any[];
  onApplyReply?: (text: string) => void;
  compact?: boolean;
}

export function ContextualSalesGuide({ lead, messages, onApplyReply, compact = false }: ContextualSalesGuideProps) {
  const currentStage = lead.status || 'new_enquiry';
  const playbook = getStagePlaybook(currentStage, lead);

  const [expandedSection, setExpandedSection] = useState<'prosper' | 'questions' | 'objections' | 'pitch'>('questions');
  const [copiedIndex, setCopiedIndex] = useState<string | null>(null);

  const isStale = isGenericPlaceholderQuestions(lead.contextual_probing_questions);

  const [probingQuestions, setProbingQuestions] = useState<Array<{ english: string; tanglish: string; purpose: string }>>(() => {
    if (lead.contextual_probing_questions && lead.contextual_probing_questions.length > 0 && !isStale) {
      return lead.contextual_probing_questions;
    }
    const dynamicFallback = generateSemanticFallbackQuestions(lead, undefined, messages);
    return dynamicFallback.length > 0 ? dynamicFallback : playbook.questions;
  });
  const [isLoadingAiQuestions, setIsLoadingAiQuestions] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;

    if (lead.contextual_probing_questions && lead.contextual_probing_questions.length > 0 && !isStale) {
      setProbingQuestions(lead.contextual_probing_questions);
      return;
    }

    // Trigger AI contextual question generation analyzing actual chat and requirement
    const fetchQuestions = async () => {
      setIsLoadingAiQuestions(true);
      try {
        const generated = await generateContextualProbingQuestions(lead, messages);
        if (isMounted && generated && generated.length > 0) {
          setProbingQuestions(generated);
          if (lead.id) {
            updateDoc(doc(db, 'leads', lead.id), {
              contextual_probing_questions: generated,
            }).catch(() => { });
          }
        }
      } catch (err) {
        console.warn('Could not generate contextual questions', err);
      } finally {
        if (isMounted) setIsLoadingAiQuestions(false);
      }
    };

    fetchQuestions();
    return () => {
      isMounted = false;
    };
  }, [lead.id, lead.requirement, lead.notes, messages?.length]);

  const handleRegenerateQuestions = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsLoadingAiQuestions(true);
    try {
      const generated = await generateContextualProbingQuestions(lead, messages);
      if (generated && generated.length > 0) {
        setProbingQuestions(generated);
        if (lead.id) {
          await updateDoc(doc(db, 'leads', lead.id), {
            contextual_probing_questions: generated,
          }).catch(() => { });
        }
      }
    } catch (err) {
      console.error('Failed to regenerate questions', err);
    } finally {
      setIsLoadingAiQuestions(false);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(id);
    setTimeout(() => setCopiedIndex(null), 2000);
    if (onApplyReply) {
      onApplyReply(text);
    }
  };

  const prosper = lead.prosper_breakdown;
  const audit = lead.sales_audit;

  const prosperSteps = [
    { key: 'pitch', label: 'P – Pitch', max: 5, score: prosper?.pitch ?? 3, status: prosper?.step_status?.pitch ?? 'weak', desc: 'Value hook & craft' },
    { key: 'rapport', label: 'R – Rapport', max: 5, score: prosper?.rapport ?? 3.5, status: prosper?.step_status?.rapport ?? 'weak', desc: 'Empathy & language' },
    { key: 'open_questions', label: 'O – Open Questions', max: 6, score: prosper?.open_questions ?? 3.5, status: prosper?.step_status?.open_questions ?? 'weak', desc: 'Discovery' },
    { key: 'story', label: 'S – Story', max: 5, score: prosper?.story ?? 1.5, status: prosper?.step_status?.story ?? 'missing', desc: 'Proof & case study' },
    { key: 'proposal', label: 'P – Proposal', max: 7, score: prosper?.proposal ?? 4.5, status: prosper?.step_status?.proposal ?? 'weak', desc: 'Tiered mockup quote' },
    { key: 'eliminate_objections', label: 'E – Eliminate Objections', max: 6, score: prosper?.eliminate_objections ?? 3.5, status: prosper?.step_status?.eliminate_objections ?? 'weak', desc: 'Reframing price' },
    { key: 'reserve_close', label: 'R – Reserve & Close', max: 6, score: prosper?.reserve_close ?? 2.5, status: prosper?.step_status?.reserve_close ?? 'missing', desc: 'Cutoff urgency & 50%' },
  ];

  const stepTone = (status: ProsperStepStatus) =>
    status === 'completed' ? 'text-primary-dark' : status === 'weak' ? 'text-[#8A5300]' : 'text-red-700';
  const stepWord = (status: ProsperStepStatus) => (status === 'completed' ? 'Done' : status === 'weak' ? 'Weak' : 'Not done');
  const draft = prosper?.suggested_whatsapp_draft;
  const nextAction = prosper?.next_best_action || playbook.objective;

  const Section: React.FC<{ id: typeof expandedSection; title: string; count?: number; extra?: React.ReactNode; children: React.ReactNode }> = ({ id, title, count, extra, children }) => {
    const open = expandedSection === id;
    return (
      <div className="border-t border-black/[0.06]">
        <div className="flex items-center gap-2 px-5">
          <button
            type="button"
            onClick={() => setExpandedSection(open ? ('' as any) : id)}
            aria-expanded={open}
            className="flex flex-1 items-center justify-between py-3 text-left text-sm font-semibold text-ink"
          >
            <span>
              {title}
              {typeof count === 'number' && <span className="ml-1.5 font-normal text-secondary">{count}</span>}
            </span>
            {open ? <ChevronUp size={16} className="text-secondary" aria-hidden /> : <ChevronDown size={16} className="text-secondary" aria-hidden />}
          </button>
          {extra}
        </div>
        {open && <div className="px-5 pb-4">{children}</div>}
      </div>
    );
  };

  const CopyButton: React.FC<{ text: string; id: string; label?: string }> = ({ text, id, label = 'Use this reply' }) => (
    <button
      type="button"
      onClick={() => handleCopy(text, id)}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-btn px-3 text-xs font-semibold text-primary-dark hover:bg-primary/10"
    >
      {copiedIndex === id ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
      {copiedIndex === id ? 'Copied' : label}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Do this now: one action and a reply ready to send. */}
      <section className="rounded-card bg-paper shadow-card px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-secondary">Do this now · {playbook.stageName}</p>
          {lead.intent_tier && (
            <span className="text-xs text-secondary">
              {lead.intent_tier.charAt(0) + lead.intent_tier.slice(1).toLowerCase()} intent · {lead.intent_score ?? 50}/100
            </span>
          )}
        </div>
        <p className="mt-1.5 text-base font-semibold leading-snug text-ink [text-wrap:pretty]">{nextAction}</p>
        {draft && (
          <div className="mt-3 rounded-input bg-surface px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-secondary">Reply you can send</p>
              <CopyButton text={draft} id="draft" />
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink">{draft}</p>
          </div>
        )}
        {!compact && playbook.checklist.length > 0 && (
          <div className="mt-4">
            <p className="text-xs font-semibold text-secondary">Before moving to the next stage</p>
            <ul className="mt-1.5 space-y-1">
              {playbook.checklist.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 text-sm text-ink">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-primary/60" aria-hidden />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Help, folded away until needed. */}
      <section className="overflow-hidden rounded-card bg-paper shadow-card">
        <Section
          id="questions"
          title="Questions to ask"
          count={probingQuestions.length}
          extra={
            <button
              type="button"
              onClick={handleRegenerateQuestions}
              disabled={isLoadingAiQuestions}
              className="inline-flex h-8 items-center gap-1 rounded-btn px-2.5 text-xs font-semibold text-secondary hover:bg-well hover:text-ink disabled:opacity-50"
              title="Make new questions from the chat"
            >
              <RotateCcw size={12} className={isLoadingAiQuestions ? 'animate-spin' : ''} aria-hidden /> New
            </button>
          }
        >
          <ul className="divide-y divide-black/[0.06]">
            {probingQuestions.map((q, idx) => (
              <li key={idx} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm text-ink">{q.tanglish || q.english}</p>
                  {q.tanglish && q.english && <p className="mt-0.5 text-xs text-secondary">{q.english}</p>}
                </div>
                <CopyButton text={q.tanglish || q.english} id={`q-${idx}`} label="Use" />
              </li>
            ))}
          </ul>
        </Section>

        {playbook.objections.length > 0 && <Section id="objections" title="If they say…" count={playbook.objections.length}>
          <ul className="space-y-3">
            {playbook.objections.map((obj, idx) => (
              <li key={idx} className="rounded-input bg-surface px-3 py-2.5">
                <p className="text-sm font-semibold text-ink">“{obj.objection}”</p>
                <div className="mt-1 flex items-start justify-between gap-3">
                  <p className="text-sm text-ink/90">{obj.tanglishScript || obj.handlingScript}</p>
                  <CopyButton text={obj.tanglishScript || obj.handlingScript} id={`o-${idx}`} label="Use" />
                </div>
              </li>
            ))}
          </ul>
        </Section>}

        {playbook.pitchTechniques.length > 0 && <Section id="pitch" title="What makes us different" count={playbook.pitchTechniques.length}>
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
            {playbook.pitchTechniques.map((pitch, idx) => (
              <li key={idx}>{pitch}</li>
            ))}
          </ul>
        </Section>}

        {!compact && (
          <Section id="prosper" title="How the conversation is going" extra={<span className="text-xs tabular-nums text-secondary">{audit?.prosper_score ?? '—'}/40</span>}>
            <ul className="divide-y divide-black/[0.06]">
              {prosperSteps.map((st) => (
                <li key={st.key} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="text-ink">
                    {st.label.replace(/^.\s–\s/, '')}
                    <span className="ml-1.5 text-xs text-secondary">{st.desc}</span>
                  </span>
                  <span className={`shrink-0 text-xs font-semibold ${stepTone(st.status)}`}>{stepWord(st.status)}</span>
                </li>
              ))}
            </ul>
            {prosper?.coaching_tips && prosper.coaching_tips.length > 0 && (
              <div className="mt-3 rounded-input bg-surface px-3 py-2.5">
                <p className="text-xs font-semibold text-secondary">Tips</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink">
                  {prosper.coaching_tips.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              </div>
            )}
          </Section>
        )}
      </section>
    </div>
  );
}
