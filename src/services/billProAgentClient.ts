import type { ScreenControl } from './screenControls';
/**
 * Browser side of the Bill Pro agent (functions/src/ai/agent.ts).
 * Streams step events while Claude works, then returns the final reply.
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';

export type AgentStepStatus = 'running' | 'done' | 'error' | 'awaiting_approval' | 'denied';

export interface AgentStepView {
  id: string;
  tool: string;
  label: string;
  status: AgentStepStatus;
  undoId?: string;
  undone?: boolean;
}

export interface AgentUiAction {
  type: 'navigate' | 'prefill_document' | 'draft_whatsapp' | 'fill_form' | 'operate_screen';
  path: string;
  state?: Record<string, unknown>;
  label: string;
}

export interface AgentResult {
  sessionId: string;
  status: 'done' | 'needs_approval' | 'error';
  text: string;
  steps: AgentStepView[];
  uiActions: AgentUiAction[];
  approval: { summary: string } | null;
  costUsd: number;
}

export interface AgentRequest {
  sessionId: string;
  message?: string;
  approval?: { decision: 'approve' | 'deny' };
  pageContext?: { path?: string; title?: string; leadId?: string; controls?: ScreenControl[] };
}

export type AgentEvent =
  | { type: 'progress'; tool: string; label: string }
  | { type: 'step'; step: AgentStepView }
  | { type: 'approval'; step: AgentStepView }
  | { type: 'thinking'; text: string };

/**
 * True when the error means the agent function isn't deployed / reachable yet. A call to a
 * function that doesn't exist fails its CORS preflight, which Firebase reports as a bare
 * "internal" error (errors the agent itself raises carry their own code and message).
 */
export function isAgentUnavailable(err: any): boolean {
  const code = String(err?.code || '');
  const message = String(err?.message || '').trim().toLowerCase();
  if (code === 'functions/not-found' || code === 'functions/unavailable') return true;
  return code === 'functions/internal' && (message === 'internal' || /not ?found|cors|failed to fetch/.test(message));
}

export async function runBillProAgent(req: AgentRequest, onEvent: (e: AgentEvent) => void): Promise<AgentResult> {
  if (!functions) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<AgentRequest, AgentResult, AgentEvent>(functions, 'billProAgent', { timeout: 180_000 });
  const { stream, data } = await callable.stream(req);
  // If the call fails, both the stream and `data` reject; the stream's error is the one we throw,
  // so keep `data` from surfacing as an unhandled rejection.
  data.catch(() => undefined);
  for await (const event of stream) {
    try {
      onEvent(event);
    } catch (err) {
      console.warn('[billProAgent] event handler failed', err);
    }
  }
  return await data;
}

export async function undoBillProAgentAction(actionId: string): Promise<string> {
  if (!functions) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<{ actionId: string }, { ok: boolean; message: string }>(functions, 'undoAgentAction');
  const res = await callable({ actionId });
  return res.data.message;
}
