import { snapshotScreenControls, runScreenSteps, type ScreenStep } from '../services/screenControls';
import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { BillProSpeechEngine } from '../services/billProSpeechEngine';
import { BillProInputEngine, type VoicePhase } from '../services/billProInputEngine';
import {
    type AiChatMessage,
    type AiChatSession,
    generateChatTitle,
    loadLocalSessions,
    saveLocalSessions,
    syncSessionToFirestore,
    loadFirestoreSessions,
    deleteFirestoreSession,
    clearAllFirestoreSessions
} from '../services/aiChatHistoryService';
import {
    isAgentUnavailable,
    runBillProAgent,
    undoBillProAgentAction,
    type AgentRequest,
    type AgentResult,
    type AgentStepView,
} from '../services/billProAgentClient';
import toast from 'react-hot-toast';
import { requestFormFill } from '../services/formAutopilot';

type DeviceClass = 'Class_A' | 'Class_B' | 'Class_C';

interface DeviceCapabilities {
    deviceClass: DeviceClass;
    hasAudioInput: boolean;
    hasAudioOutput: boolean;
    hasDisplay: boolean;
}

interface AiContextType {
    isOpen: boolean;
    setIsOpen: (isOpen: boolean) => void;
    toggleAi: () => void;

    // Core states
    status: 'disconnected' | 'connecting' | 'idle' | 'listening' | 'understanding' | 'working' | 'waiting_for_confirmation' | 'speaking' | 'error';
    setStatus: (status: AiContextType['status']) => void;

    // Rive Avatar states
    avatarState: 'idle' | 'thinking' | 'warning' | 'celebrating';
    severity: 'LOW' | 'MEDIUM' | 'HIGH';

    // Data tracking
    transcript: string;
    setTranscript: (text: string) => void;
    aiResponse: string;
    setAiResponse: (text: string) => void;

    // Device & Architecture hooks
    capabilities: DeviceCapabilities | null;

    // Methods
    startSession: () => Promise<void>;
    stopSession: () => void;
    /** Voice conversation on: it listens, shows your words as you speak, and reads replies aloud. */
    voiceOn: boolean;
    toggleVoice: () => void;
    /** Makes Bill Pro stop talking and listen. */
    interruptSpeaking: () => void;
    /** Mic muted: voice stays on and replies are still read aloud, but nothing you say is heard. */
    micMuted: boolean;
    toggleMute: () => void;
    /** Words heard so far while you are speaking (before the request is sent). */
    liveTranscript: string;
    /** waiting for you → hearing you → writing down what you said. */
    voicePhase: VoicePhase;
    /** Why voice stopped (mic blocked, unsupported browser…), shown in the chat panel. */
    voiceError: string | null;
    sendText: (text: string) => void;

    // Bill Pro agent (Claude): approvals & undo for the steps it takes
    agentBusy: boolean;
    respondToAgentApproval: (messageId: string, decision: 'approve' | 'deny') => void;
    undoAgentStep: (messageId: string, stepId: string) => void;

    // Message & Session History (ChatGPT-style)
    messages: AiChatMessage[];
    sessions: AiChatSession[];
    activeSessionId: string | null;
    activeSession: AiChatSession | null;
    startNewChat: () => void;
    selectSession: (sessionId: string) => void;
    deleteSession: (sessionId: string) => void;
    clearAllHistory: () => void;
    isHistoryOpen: boolean;
    setIsHistoryOpen: (open: boolean) => void;
    toggleHistory: () => void;
}

/**
 * Reads a short spoken answer to an Approve card: "approve", "yes go ahead", "confirm", "sari" → approve;
 * "cancel", "no", "don't", "vendam" → cancel. Anything longer or unclear → null (treated as a new request).
 */
function spokenApprovalDecision(text: string): 'approve' | 'deny' | null {
    const t = text.toLowerCase().replace(/[^a-z\s\u0B80-\u0BFF]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t || t.split(' ').length > 5) return null;
    if (/\b(cancel|no|nope|don ?t|do not|stop|wait|vendam|venam|venda|illa)\b|வேண்டாம்|இல்லை/.test(t)) return 'deny';
    if (/\b(approve|approved|yes|yeah|yep|confirm|ok|okay|go ahead|do it|proceed|sure|sari|seri|aama|podu)\b|சரி|ஆமா/.test(t)) return 'approve';
    return null;
}

/** Words that only mean "be quiet" (English, Tamil, Tanglish). */
const STOP_WORDS = /^(ok(ay)?[,\s]*)?(stop|wait|enough|hold on|cancel that|shut up|ஸ்டாப்|வெயிட்|நிறுத்து(ங்க)?|போதும்|சும்மா இருங்க|இருங்க)[\s.!।,]*$/i;

function words(text: string): string[] {
    return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 1);
}

/** True when what the mic heard is mostly Bill Pro's own spoken reply (speaker echo). */
function isEchoOf(heard: string, spoken: string): boolean {
    const h = words(heard);
    if (!spoken || h.length < 3) return false;
    const said = new Set(words(spoken));
    return h.filter(w => said.has(w)).length / h.length >= 0.7;
}

/**
 * The part of a reply that is read aloud: the first paragraph, at most about two sentences.
 * The full answer (tables, lists, details) is always in the chat.
 */
function shortForSpeech(text: string): string {
    const firstBlock = text.split(/\n\s*\n/).find(b => b.trim() && !/^\s*[|#-]/.test(b)) || text;
    const sentences = firstBlock.replace(/\s+/g, ' ').match(/[^.!?।]+[.!?।]+|[^.!?।]+$/g) || [firstBlock];
    let out = '';
    for (const sentence of sentences) {
        if (out && (out.length + sentence.length > 260 || out.split(/[.!?।]/).filter(Boolean).length >= 2)) break;
        out += sentence;
    }
    out = out.trim();
    if (out.length < text.trim().length - 20) {
        out += /[\u0B80-\u0BFF]/.test(text) ? ' மீதி விவரங்கள் சாட்டில் இருக்கு.' : ' The rest is in the chat.';
    }
    return out;
}

const AiContext = createContext<AiContextType | undefined>(undefined);

export const AiProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    // UI toggles
    const [isOpen, setIsOpen] = useState(false);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);

    // Unified State Management
    const [status, setStatus] = useState<AiContextType['status']>('disconnected');
    const [avatarState, setAvatarState] = useState<AiContextType['avatarState']>('idle');
    const [severity, setSeverity] = useState<AiContextType['severity']>('LOW');
    const [voiceOn, setVoiceOn] = useState(false);
    const [liveTranscript, setLiveTranscript] = useState('');
    const [voicePhase, setVoicePhase] = useState<VoicePhase>('waiting');
    const [voiceError, setVoiceError] = useState<string | null>(null);

    const [transcript, setTranscript] = useState('');
    const [aiResponse, setAiResponse] = useState('');

    // ChatGPT Sessions & Messages
    const [sessions, setSessions] = useState<AiChatSession[]>([]);
    const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
    const [messages, setMessages] = useState<AiChatMessage[]>([]);
    const activeSessionIdRef = useRef<string | null>(null);

    useEffect(() => {
        activeSessionIdRef.current = activeSessionId;
    }, [activeSessionId]);

    // Cross-Device Architecture 
    const [capabilities, setCapabilities] = useState<DeviceCapabilities | null>(null);

    const { user } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [agentBusy, setAgentBusy] = useState(false);
    // Refs so the voice loop (whose callback is created once per listen) always sees the latest values.
    const locationRef = useRef(location);
    locationRef.current = location;
    const agentBusyRef = useRef(false);
    /** Reply message whose Approve card is waiting, so it can be answered by voice. */
    const pendingApprovalIdRef = useRef<string | null>(null);
    const voiceSessionRef = useRef(false);
    const sendTextRef = useRef<(text: string) => void>(() => undefined);
    const respondToApprovalRef = useRef<(messageId: string, decision: 'approve' | 'deny') => void>(() => undefined);

    // Engine Refs
    const speechEngineRef = useRef<BillProSpeechEngine | null>(null);
    /** What was last read aloud, to recognise it if the mic hears it back. */
    const lastSpokenRef = useRef('');
    const [micMuted, setMicMuted] = useState(false);
    const micMutedRef = useRef(false);
    const inputEngineRef = useRef<BillProInputEngine | null>(null);

    const toggleAi = () => setIsOpen(prev => !prev);
    const toggleHistory = useCallback(() => setIsHistoryOpen(prev => !prev), []);

    // 1. Hardware Profile Detection
    useEffect(() => {
        const detectHardwareProfile = async () => {
            const hasDisplay = window.matchMedia('(min-width: 320px)').matches;
            let hasAudioInput = false;
            let hasAudioOutput = !!(window.AudioContext || (window as any).webkitAudioContext);

            try {
                const devices = await navigator.mediaDevices.enumerateDevices();
                hasAudioInput = devices.some(device => device.kind === 'audioinput');
            } catch (e) {
                console.warn("Media permissions restricted.");
            }

            let deviceClass: DeviceClass = 'Class_C';
            if (hasDisplay && hasAudioInput && hasAudioOutput) {
                deviceClass = 'Class_A';
            } else if (!hasDisplay && hasAudioInput && hasAudioOutput) {
                deviceClass = 'Class_B';
            }

            setCapabilities({ deviceClass, hasAudioInput, hasAudioOutput, hasDisplay });
        };
        detectHardwareProfile();
    }, []);

    // 2. Initialize and Synchronize Chat History
    useEffect(() => {
        const initHistory = async () => {
            // Load local sessions
            let localSessions = loadLocalSessions(user?.uid);

            // If empty, create a sample yesterday conversation so user can immediately view and experience yesterday's chat
            if (localSessions.length === 0) {
                const yesterdayDate = new Date();
                yesterdayDate.setDate(yesterdayDate.getDate() - 1);
                yesterdayDate.setHours(15, 30, 0, 0);
                const yMs = yesterdayDate.getTime();

                const seedYesterday: AiChatSession = {
                    id: 'session_yesterday_seed',
                    title: 'Yesterday Sales & Invoices Summary',
                    createdAt: yMs,
                    updatedAt: yMs,
                    messages: [
                        {
                            id: 'msg_y1',
                            type: 'user',
                            text: 'Give me yesterday sales summary and pending invoices',
                            timestamp: yMs
                        },
                        {
                            id: 'msg_y2',
                            type: 'ai',
                            text: 'Yesterday, 5 invoices were generated totaling ₹24,800. Top selling category was Custom Wooden & Crystal Trophies. 2 invoices have pending balance (totaling ₹6,200).',
                            timestamp: yMs + 2500
                        }
                    ],
                    userId: user?.uid
                };
                localSessions = [seedYesterday];
                saveLocalSessions(localSessions, user?.uid);
            }

            setSessions(localSessions);
            if (localSessions.length > 0 && !activeSessionIdRef.current) {
                setActiveSessionId(localSessions[0].id);
                setMessages(localSessions[0].messages);
            }

            // Sync with Firestore in background
            if (user?.uid) {
                try {
                    const remote = await loadFirestoreSessions(user.uid);
                    if (remote.length > 0) {
                        setSessions(prev => {
                            const map = new Map<string, AiChatSession>();
                            remote.forEach(s => map.set(s.id, s));
                            prev.forEach(s => {
                                if (!map.has(s.id) || (s.updatedAt > (map.get(s.id)?.updatedAt || 0))) {
                                    map.set(s.id, s);
                                }
                            });
                            const merged = Array.from(map.values()).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
                            saveLocalSessions(merged, user.uid);
                            return merged;
                        });
                    }
                } catch (err) {
                    console.warn('Could not sync remote chat sessions:', err);
                }
            }
        };

        initHistory();
    }, [user?.uid]);

    // Active session memo
    const activeSession = useMemo(() => {
        return sessions.find(s => s.id === activeSessionId) || null;
    }, [sessions, activeSessionId]);

    // Helper: append a message to active session (or create a new session)
    const appendMessage = useCallback((msg: { type: 'user' | 'ai'; text: string } & Partial<Pick<AiChatMessage, 'steps' | 'approval' | 'working'>>): string => {
        const chatMsg: AiChatMessage = {
            ...msg,
            id: 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
            type: msg.type,
            text: msg.text,
            timestamp: Date.now()
        };

        setSessions(prevSessions => {
            const currentId = activeSessionIdRef.current;
            const sessionIndex = currentId ? prevSessions.findIndex(s => s.id === currentId) : -1;
            let updatedSessions: AiChatSession[] = [];
            let targetSession: AiChatSession;

            if (sessionIndex >= 0) {
                const existing = prevSessions[sessionIndex];
                const updatedMessages = [...existing.messages, chatMsg];
                const isFirstUser = existing.messages.filter(m => m.type === 'user').length === 0 && msg.type === 'user';

                targetSession = {
                    ...existing,
                    title: (isFirstUser || existing.title === 'New Conversation') ? generateChatTitle(msg.text) : existing.title,
                    updatedAt: Date.now(),
                    messages: updatedMessages
                };
                updatedSessions = [...prevSessions];
                updatedSessions[sessionIndex] = targetSession;
            } else {
                // Reuse an id chosen up front (the agent needs it before this updater runs)
                const newId = currentId || 'session_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
                activeSessionIdRef.current = newId;
                setActiveSessionId(newId);

                targetSession = {
                    id: newId,
                    title: msg.type === 'user' ? generateChatTitle(msg.text) : 'Bill Pro Conversation',
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                    messages: [chatMsg],
                    userId: user?.uid
                };
                updatedSessions = [targetSession, ...prevSessions];
            }

            saveLocalSessions(updatedSessions, user?.uid);
            syncSessionToFirestore(targetSession, user?.uid);
            return updatedSessions;
        });

        setMessages(prev => [...prev, chatMsg]);
        return chatMsg.id;
    }, [user?.uid]);

    /** Update one message in place (live agent steps, approval state, final text). */
    const patchMessage = useCallback((messageId: string, patch: (m: AiChatMessage) => AiChatMessage) => {
        setMessages(prev => prev.map(m => (m.id === messageId ? patch(m) : m)));
        setSessions(prevSessions => {
            const currentId = activeSessionIdRef.current;
            const idx = prevSessions.findIndex(s => s.id === currentId);
            if (idx < 0) return prevSessions;
            const existing = prevSessions[idx];
            if (!existing.messages.some(m => m.id === messageId)) return prevSessions;
            const updated = { ...existing, updatedAt: Date.now(), messages: existing.messages.map(m => (m.id === messageId ? patch(m) : m)) };
            const next = [...prevSessions];
            next[idx] = updated;
            saveLocalSessions(next, user?.uid);
            if (!updated.messages.some(m => m.working)) syncSessionToFirestore(updated, user?.uid);
            return next;
        });
    }, [user?.uid]);

    // Session controls
    const startNewChat = useCallback(() => {
        activeSessionIdRef.current = null;
        setActiveSessionId(null);
        setMessages([]);
        setAiResponse('');
        setTranscript('');
    }, []);

    const selectSession = useCallback((sessionId: string) => {
        activeSessionIdRef.current = sessionId;
        setActiveSessionId(sessionId);
        setSessions(prev => {
            const session = prev.find(s => s.id === sessionId);
            if (session) {
                setMessages(session.messages);
                setAiResponse('');
                setTranscript('');
            }
            return prev;
        });
    }, []);

    const deleteSession = useCallback((sessionId: string) => {
        setSessions(prev => {
            const filtered = prev.filter(s => s.id !== sessionId);
            saveLocalSessions(filtered, user?.uid);
            deleteFirestoreSession(sessionId, user?.uid);
            return filtered;
        });
        if (activeSessionIdRef.current === sessionId) {
            startNewChat();
        }
    }, [user?.uid, startNewChat]);

    const clearAllHistory = useCallback(() => {
        setSessions([]);
        saveLocalSessions([], user?.uid);
        clearAllFirestoreSessions(user?.uid);
        startNewChat();
    }, [user?.uid, startNewChat]);

    // ---- Voice conversation ---------------------------------------------------------------
    // One chat for everything: what you say is written into the chat as you speak, the reply is
    // shown in the chat and read aloud, then it listens again. Typing works at any time.

    /** A finished spoken request: answers a waiting Approve card, or goes to the agent. */
    const handleSpoken = (text: string) => {
        // "Stop" / "wait" on its own just silences Bill Pro; it isn't a request.
        if (STOP_WORDS.test(text.trim())) {
            speechEngineRef.current?.stop();
            startListening(true);
            return;
        }
        // Bill Pro's own voice picked up by the mic (speakers, no headphones): ignore it.
        if (isEchoOf(text, lastSpokenRef.current)) {
            startListening(true);
            return;
        }
        const pendingId = pendingApprovalIdRef.current;
        const decision = pendingId ? spokenApprovalDecision(text) : null;
        if (pendingId && decision) respondToApprovalRef.current(pendingId, decision);
        else sendTextRef.current(text);
    };

    /**
     * Listens for your next request. With `bargeIn` it listens while Bill Pro is speaking,
     * and talking over it (or saying "stop") makes it go quiet straight away.
     */
    const startListening = (force = false, bargeIn = false) => {
        const engine = inputEngineRef.current;
        if (!engine || !voiceSessionRef.current || micMutedRef.current || (agentBusyRef.current && !force)) return;
        if (!bargeIn) setStatus('listening');
        void engine.listen({
            onBargeIn: () => {
                speechEngineRef.current?.stop();
                setStatus('listening');
                setAvatarState('idle');
            },
            onPhase: (phase) => {
                setVoicePhase(phase);
                if (phase === 'waiting') setLiveTranscript('');
            },
            onInterim: (heard) => setLiveTranscript(heard),
            onFinal: (heard) => {
                setLiveTranscript('');
                setVoicePhase('waiting');
                handleSpoken(heard);
            },
            onFatal: (message) => {
                setVoiceError(message);
                stopSessionRef.current();
            },
            onNotice: (message) => toast.error(message),
        }, { bargeIn });
    };

    /** Reads a reply aloud while the voice conversation is on, then listens again. */
    const speakReply = (text: string) => {
        if (!voiceSessionRef.current) return;
        const engine = inputEngineRef.current;
        const spoken = shortForSpeech(text);
        lastSpokenRef.current = spoken;
        // Keep listening while speaking, so you can cut in at any time.
        engine?.stop();
        startListening(true, true);
        setStatus('speaking');
        speechEngineRef.current?.speak(spoken, {
            onDone: () => {
                if (!voiceSessionRef.current) return;
                if (engine?.listening) {
                    engine.endBargeIn();
                    setStatus('listening');
                } else {
                    setStatus('listening');
                    setTimeout(() => startListening(true), 250);
                }
            },
        });
    };

    /** Mutes / unmutes your microphone without ending voice. */
    const toggleMute = () => {
        const next = !micMutedRef.current;
        micMutedRef.current = next;
        setMicMuted(next);
        if (next) {
            inputEngineRef.current?.stop();
            setLiveTranscript('');
            setVoicePhase('waiting');
        } else if (voiceSessionRef.current && !agentBusyRef.current && status !== 'speaking') {
            startListening();
        } else if (voiceSessionRef.current && status === 'speaking') {
            startListening(true, true);
        }
    };

    /** Tap to make Bill Pro stop talking and listen. */
    const interruptSpeaking = () => {
        speechEngineRef.current?.stop();
        inputEngineRef.current?.endBargeIn();
        if (voiceSessionRef.current) {
            if (inputEngineRef.current?.listening) setStatus('listening');
            else startListening(true);
        }
    };

    const startSession = async () => {
        if (!user) return;
        if (!speechEngineRef.current) speechEngineRef.current = new BillProSpeechEngine();
        if (!inputEngineRef.current) {
            inputEngineRef.current = new BillProInputEngine();
        }
        setVoiceError(null);
        setLiveTranscript('');
        voiceSessionRef.current = true;
        setVoiceOn(true);
        if (agentBusyRef.current) setStatus('working'); // it starts listening once the reply is read
        else startListening();
    };

    const stopSession = () => {
        voiceSessionRef.current = false;
        micMutedRef.current = false;
        setMicMuted(false);
        setVoiceOn(false);
        setLiveTranscript('');
        speechEngineRef.current?.stop();
        inputEngineRef.current?.release();
        setVoicePhase('waiting');
        setStatus(agentBusyRef.current ? 'working' : 'idle');
        setAvatarState('idle');
    };
    const stopSessionRef = useRef(stopSession);
    stopSessionRef.current = stopSession;

    const toggleVoice = () => {
        if (voiceSessionRef.current) stopSession();
        else void startSession();
    };

    // ---- Bill Pro agent (Claude, runs in the billProAgent Cloud Function) -------------------

    /** Applies the screens the agent asked to open (after it finished talking). */
    const applyAgentUiActions = (result: AgentResult) => {
        // Clicks, ticks and selections on the current screen run in order, while you watch.
        const screenActions = (result.uiActions || []).filter(a => a.type === 'operate_screen');
        if (screenActions.length) {
            setTimeout(async () => {
                for (const a of screenActions) {
                    const st = (a.state || {}) as { steps?: ScreenStep[]; approved?: boolean };
                    const { problems } = await runScreenSteps(st.steps || [], Boolean(st.approved));
                    problems.forEach(p => toast.error(p));
                }
            }, 300);
        }
        const action = [...(result.uiActions || [])].reverse().find(a => a.type !== 'operate_screen');
        if (!action) return;
        setTimeout(() => {
            if (action.type === 'fill_form') {
                // Queue the on-screen fill first; the form picks it up when it mounts (or at once if open).
                const st = (action.state || {}) as { form?: string; fields?: Record<string, unknown> };
                if (st.form === 'lead') requestFormFill('lead', st.fields || {}, 'Filled from your request');
                navigate(action.path);
                // Step aside so the form is visible while it fills (voice keeps listening; the chat reopens from "Ask Bill Pro").
                setIsOpen(false);
                return;
            }
            navigate(action.path, action.state ? { state: action.state } : undefined);
            // Let the user watch the invoice/quotation form fill in.
            if (action.type === 'prefill_document') setIsOpen(false);
        }, 400);
    };

    /** Merges a live step event into the reply's step list. */
    const upsertStep = (steps: AgentStepView[] | undefined, step: AgentStepView): AgentStepView[] => {
        const list = [...(steps || [])].filter(s => !(s.status === 'running' && s.tool === step.tool));
        const i = list.findIndex(s => s.id === step.id);
        if (i >= 0) list[i] = { ...list[i], ...step };
        else list.push(step);
        return list;
    };

    /** One agent turn: a new message or the answer to an Approve card. */
    const runAgentTurn = async (req: Omit<AgentRequest, 'sessionId' | 'pageContext'>, replyMessageId: string): Promise<void> => {
        if (!activeSessionIdRef.current) {
            const newId = 'session_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
            activeSessionIdRef.current = newId;
            setActiveSessionId(newId);
        }
        const loc = locationRef.current;
        const leadMatch = loc.pathname.match(/^\/leads\/([^/]+)$/);
        agentBusyRef.current = true;
        setAgentBusy(true);
        setStatus('working');
        setAvatarState('thinking');
        // Don't listen while working, or the mic picks up the spoken reply.
        inputEngineRef.current?.stop();
        setLiveTranscript('');
        const resumeListening = () => {
            if (voiceSessionRef.current) setTimeout(() => startListening(), 300);
        };
        try {
            const result = await runBillProAgent(
                {
                    ...req,
                    sessionId: activeSessionIdRef.current!,
                    pageContext: {
                        path: loc.pathname + loc.search,
                        title: document.title,
                        ...(leadMatch && leadMatch[1] !== 'new' ? { leadId: leadMatch[1] } : {}),
                        controls: snapshotScreenControls(),
                    },
                },
                (event) => {
                    if (event.type === 'progress') {
                        patchMessage(replyMessageId, m => ({ ...m, steps: [...(m.steps || []).filter(s => s.status !== 'running'), { id: `run_${Date.now()}`, tool: event.tool, label: event.label, status: 'running' }] }));
                    } else if (event.type === 'step' || event.type === 'approval') {
                        patchMessage(replyMessageId, m => ({ ...m, steps: upsertStep(m.steps, event.step) }));
                    }
                }
            );

            const text = result.text || (result.status === 'needs_approval' ? 'I need your OK before I do this:' : 'Done.');
            patchMessage(replyMessageId, m => ({
                ...m,
                working: false,
                text,
                steps: [...(m.steps || []).filter(s => s.status !== 'running' && !result.steps.some(r => r.id === s.id)), ...result.steps],
                ...(result.approval ? { approval: { summary: result.approval.summary, state: 'pending' as const } } : {}),
            }));
            setAiResponse(text);
            if (result.status === 'needs_approval') {
                pendingApprovalIdRef.current = replyMessageId;
                setStatus('waiting_for_confirmation');
                setAvatarState('warning');
                speakReply(`${result.approval?.summary || text} Say approve, or cancel.`);
            } else {
                setStatus(result.status === 'error' ? 'error' : 'idle');
                setAvatarState(result.status === 'error' ? 'warning' : 'idle');
                if (result.status !== 'error') speakReply(text);
                else resumeListening();
            }
            applyAgentUiActions(result);
        } catch (err: any) {
            console.error('Bill Pro agent failed:', err);
            const msg = isAgentUnavailable(err)
                ? "⚠️ I can't reach Bill Pro AI right now. Check your internet connection and try again."
                : /credit balance/i.test(err?.message || '')
                    ? '⚠️ Bill Pro AI is paused: its Claude API account has run out of credits. An admin needs to add credits in the Claude Console (Billing).'
                    : err?.message ? `⚠️ ${err.message}` : '⚠️ Bill Pro AI could not finish that. Please try again.';
            patchMessage(replyMessageId, m => ({ ...m, working: false, text: msg, steps: (m.steps || []).filter(s => s.status !== 'running') }));
            setStatus('error');
            setAvatarState('warning');
            resumeListening();
        } finally {
            agentBusyRef.current = false;
            setAgentBusy(false);
        }
    };

    const respondToAgentApproval = (messageId: string, decision: 'approve' | 'deny') => {
        if (agentBusyRef.current) return;
        if (pendingApprovalIdRef.current === messageId) pendingApprovalIdRef.current = null;
        patchMessage(messageId, m => ({ ...m, approval: m.approval ? { ...m.approval, state: decision === 'approve' ? 'approved' : 'denied' } : m.approval }));
        appendMessage({ type: 'user', text: decision === 'approve' ? 'Approve' : 'Cancel' });
        const replyId = appendMessage({ type: 'ai', text: '', working: true, steps: [] });
        void runAgentTurn({ approval: { decision } }, replyId);
    };

    const undoAgentStep = async (messageId: string, stepId: string) => {
        const msg = messages.find(m => m.id === messageId);
        const step = msg?.steps?.find(s => s.id === stepId);
        if (!step?.undoId || step.undone) return;
        try {
            const res = await undoBillProAgentAction(step.undoId);
            patchMessage(messageId, m => ({ ...m, steps: (m.steps || []).map(s => (s.id === stepId ? { ...s, undone: true } : s)) }));
            toast.success(res);
        } catch (err: any) {
            toast.error(err?.message || 'Could not undo that change.');
        }
    };

    const sendText = (text: string) => {
        if (agentBusyRef.current) return;
        // Moving on without answering a waiting Approve card: the server treats it as declined.
        if (pendingApprovalIdRef.current) {
            const waitingId = pendingApprovalIdRef.current;
            pendingApprovalIdRef.current = null;
            patchMessage(waitingId, m => (m.approval?.state === 'pending' ? { ...m, approval: { ...m.approval, state: 'denied' } } : m));
        }
        setTranscript(text);
        appendMessage({ type: 'user', text });
        const replyId = appendMessage({ type: 'ai', text: '', working: true, steps: [] });
        void runAgentTurn({ message: text }, replyId);
    };

    sendTextRef.current = sendText;
    respondToApprovalRef.current = respondToAgentApproval;

    useEffect(() => {
        return () => stopSession();
    }, []);

    return (
        <AiContext.Provider value={{
            isOpen, setIsOpen, toggleAi,
            status, setStatus,
            avatarState, severity,
            transcript, setTranscript,
            aiResponse, setAiResponse,
            messages,
            agentBusy, respondToAgentApproval, undoAgentStep,
            startSession, stopSession, sendText,
            voiceOn, toggleVoice, interruptSpeaking, micMuted, toggleMute, liveTranscript, voicePhase, voiceError,
            capabilities,
            sessions, activeSessionId, activeSession,
            startNewChat, selectSession, deleteSession, clearAllHistory,
            isHistoryOpen, setIsHistoryOpen, toggleHistory
        }}>
            {children}
        </AiContext.Provider>
    );
};

export const useAi = () => {
    const context = useContext(AiContext);
    if (context === undefined) {
        throw new Error('useAi must be used within an AiProvider');
    }
    return context;
};
