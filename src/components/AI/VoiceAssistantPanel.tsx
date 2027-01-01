import React, { useState, useRef, useEffect } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { useAi } from '../../contexts/AiContext';
import { AiChatHistorySidebar } from './AiChatHistorySidebar';
import { formatMessageTime } from '../../services/aiChatHistoryService';
import { FormattedChatMessage } from './FormattedChatMessage';
import { AgentStepList } from './AgentStepList';

/**
 * Bill Pro AI: one chat with voice built in.
 * Everything lands in the chat: what you type, what you say (written live as you speak),
 * the replies, steps, approvals and results. With the mic on, replies are also read aloud
 * and it keeps listening, like a call.
 */

const EXAMPLES = [
    'Which follow-ups are due today?',
    'Add a lead: Meena, Lions Club, 12 crystal trophies for 15 Feb',
    'Show unpaid invoices, biggest first',
    'How many leads are in each pipeline?',
];

const Icon = {
    mic: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="w-[18px] h-[18px]" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path strokeLinecap="round" d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
        </svg>
    ),
    send: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-[18px] h-[18px]" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
        </svg>
    ),
    history: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="w-[18px] h-[18px]" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4.5V8H7M12 7.5V12l3 2" />
        </svg>
    ),
    plus: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} className="w-[18px] h-[18px]" aria-hidden="true">
            <path strokeLinecap="round" d="M12 5v14M5 12h14" />
        </svg>
    ),
    expand: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="w-[18px] h-[18px]" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" />
        </svg>
    ),
    collapse: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="w-[18px] h-[18px]" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M20 10h-6V4M4 14h6v6M14 10l6.5-6.5M10 14l-6.5 6.5" />
        </svg>
    ),
    close: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="w-[18px] h-[18px]" aria-hidden="true">
            <path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
        </svg>
    ),
    copy: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="w-3.5 h-3.5" aria-hidden="true">
            <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
            <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
        </svg>
    ),
};

const headerBtn =
    'h-9 w-9 inline-flex items-center justify-center rounded-full text-ink/60 hover:text-ink hover:bg-ink/[0.06] active:scale-[0.97] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

const VoiceBars: React.FC<{ mode: 'listening' | 'speaking' | 'working' }> = ({ mode }) => (
    <span className="voice-bars flex items-center gap-[3px] h-4" data-mode={mode} aria-hidden="true">
        <span /><span /><span /><span /><span />
    </span>
);

export const VoiceAssistantPanel: React.FC = () => {
    const {
        isOpen, toggleAi, status, messages,
        agentBusy, respondToAgentApproval, undoAgentStep,
        sendText, voiceOn, toggleVoice, interruptSpeaking, micMuted, toggleMute, liveTranscript, voicePhase, voiceError,
        activeSession, startNewChat, isHistoryOpen, setIsHistoryOpen, toggleHistory,
    } = useAi();

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const [textInput, setTextInput] = useState('');
    const [isExpanded, setIsExpanded] = useState(false);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [dismissedError, setDismissedError] = useState<string | null>(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, [messages, liveTranscript]);

    // Grow the message box with its text, up to a few lines.
    useEffect(() => {
        const el = inputRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    }, [textInput]);

    if (!isOpen) return null;

    const send = () => {
        const text = textInput.trim();
        if (!text || agentBusy) return;
        sendText(text);
        setTextInput('');
    };

    const copy = (text: string, id: string) => {
        navigator.clipboard.writeText(text);
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 1600);
    };

    const waitingForOk = messages.some(m => m.approval?.state === 'pending');
    const voiceMode: 'listening' | 'speaking' | 'working' =
        status === 'speaking' ? 'speaking' : agentBusy || status === 'working' ? 'working' : 'listening';
    const voiceLabel =
        micMuted && voiceMode !== 'speaking' && voiceMode !== 'working' ? 'Mic muted. Tap Unmute to talk'
        : voiceMode === 'speaking' ? 'Speaking… talk or tap Stop to cut in'
            : voiceMode === 'working' ? 'Working on it…'
                : voicePhase === 'transcribing' ? 'Writing down what you said…'
                    : voicePhase === 'hearing' ? 'Listening…'
                        : waitingForOk ? 'Say “approve” or “cancel”'
                            : 'Listening. Go ahead and speak';
    const headerLine = voiceOn ? voiceLabel : agentBusy ? 'Working on it…' : activeSession?.title || 'Ask, or tell it what to do';
    const showError = voiceError && voiceError !== dismissedError && !voiceOn;
    const showLive = voiceOn && !agentBusy && (Boolean(liveTranscript) || voicePhase !== 'waiting');
    const isEmpty = messages.length === 0 && !showLive;

    return (
        <div
            data-billpro-ai
            role="dialog"
            aria-label="Bill Pro AI"
            className={`fixed z-50 flex flex-col overflow-hidden rounded-[20px] bg-paper text-ink shadow-[0_0_0_1px_rgba(31,46,45,0.08),0_12px_32px_-8px_rgba(31,46,45,0.28),0_4px_8px_-4px_rgba(31,46,45,0.12)] ${isExpanded
                ? 'bottom-4 right-4 left-4 md:left-auto md:right-6 md:w-[880px] h-[88vh] max-h-[820px]'
                : 'bottom-4 right-4 md:right-6 w-[94vw] md:w-[420px] h-[85vh] max-h-[700px]'
                }`}
        >
            {/* Header */}
            <header className="flex items-center gap-1 px-2 py-2 border-b border-ink/[0.08] shrink-0">
                <button onClick={toggleHistory} className={`${headerBtn} ${isHistoryOpen ? 'bg-ink/[0.06] text-ink' : ''}`} title="Chat history" aria-label="Chat history" aria-pressed={isHistoryOpen}>
                    {Icon.history}
                </button>
                <div className="flex-1 min-w-0 px-1.5">
                    <h3 className="text-[15px] font-bold tracking-[-0.01em] leading-tight flex items-center gap-1.5">
                        Bill Pro AI
                        {voiceOn && <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />}
                    </h3>
                    <p className="text-[11.5px] text-ink/55 truncate leading-tight mt-0.5" aria-live="polite">{headerLine}</p>
                </div>
                <button onClick={startNewChat} className={headerBtn} title="New chat" aria-label="New chat">{Icon.plus}</button>
                <button onClick={() => setIsExpanded(p => !p)} className={`${headerBtn} hidden sm:inline-flex`} title={isExpanded ? 'Make smaller' : 'Make bigger'} aria-label={isExpanded ? 'Make smaller' : 'Make bigger'}>
                    {isExpanded ? Icon.collapse : Icon.expand}
                </button>
                <button onClick={toggleAi} className={headerBtn} title="Close" aria-label="Close Bill Pro AI">{Icon.close}</button>
            </header>

            <div className="flex-1 flex overflow-hidden relative">
                {(isHistoryOpen || isExpanded) && (
                    <div className={isExpanded ? 'w-64 md:w-72 border-r border-ink/[0.08] flex flex-col shrink-0 bg-surface/40' : 'absolute inset-0 z-20 bg-paper flex flex-col'}>
                        <AiChatHistorySidebar onClose={() => !isExpanded && setIsHistoryOpen(false)} />
                    </div>
                )}

                <div className="flex-1 flex flex-col h-full overflow-hidden">
                    {/* Conversation */}
                    <div className="flex-1 overflow-y-auto px-4 pt-4 pb-2 custom-sidebar-scrollbar">
                        {isEmpty ? (
                            <div className="h-full flex flex-col items-center justify-center text-center gap-5 pb-6">
                                <button
                                    onClick={toggleVoice}
                                    className="group h-16 w-16 rounded-full bg-primary text-paper inline-flex items-center justify-center shadow-[0_8px_20px_-6px_rgba(0,103,102,0.55)] hover:bg-primary-dark active:scale-[0.97] transition-[background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/30"
                                    aria-label="Start talking to Bill Pro AI"
                                >
                                    <span className="scale-[1.35]">{Icon.mic}</span>
                                </button>
                                <div className="space-y-1">
                                    <p className="text-[17px] font-bold tracking-[-0.01em]">Tap to talk, or type below</p>
                                    <p className="text-[12.5px] text-ink/55 max-w-[280px] mx-auto [text-wrap:pretty]">
                                        Your words appear here as you speak, and replies are read aloud. Risky changes wait for your OK.
                                    </p>
                                </div>
                                <div className="w-full max-w-[320px] flex flex-col gap-1 pt-1">
                                    {EXAMPLES.map(prompt => (
                                        <button
                                            key={prompt}
                                            onClick={() => sendText(prompt)}
                                            disabled={agentBusy}
                                            className="text-left text-[13px] text-ink/80 hover:text-ink rounded-xl px-3.5 py-2.5 bg-ink/[0.035] hover:bg-ink/[0.07] transition-colors duration-150 disabled:opacity-50"
                                        >
                                            {prompt}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-5">
                                {messages.map((msg, idx) => {
                                    const id = msg.id || String(idx);
                                    const time = msg.timestamp ? formatMessageTime(msg.timestamp) : '';
                                    if (msg.type === 'user') {
                                        return (
                                            <div key={id} className="flex justify-end">
                                                <div className="max-w-[85%] rounded-2xl rounded-br-md bg-well px-3.5 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap [text-wrap:pretty]">
                                                    {msg.text}
                                                </div>
                                            </div>
                                        );
                                    }
                                    return (
                                        <div key={id} className="group flex gap-2.5">
                                            <div className="w-6 h-6 rounded-full bg-primary text-paper text-[9.5px] font-bold flex items-center justify-center shrink-0 mt-0.5" aria-hidden="true">BP</div>
                                            <div className="flex-1 min-w-0 text-[14px] leading-relaxed space-y-2">
                                                {msg.steps && msg.steps.length > 0 && (
                                                    <AgentStepList steps={msg.steps} working={Boolean(msg.working)} onUndo={(stepId) => undoAgentStep(msg.id, stepId)} />
                                                )}
                                                {msg.working && !msg.text ? (
                                                    <div className="flex items-center gap-1 h-6" aria-label="Working">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-primary/70 animate-bounce" />
                                                        <span className="w-1.5 h-1.5 rounded-full bg-primary/70 animate-bounce [animation-delay:120ms]" />
                                                        <span className="w-1.5 h-1.5 rounded-full bg-primary/70 animate-bounce [animation-delay:240ms]" />
                                                    </div>
                                                ) : (
                                                    <FormattedChatMessage text={msg.text} />
                                                )}
                                                {msg.approval && (
                                                    <div className="rounded-xl border border-warning/45 bg-warning/[0.08] p-3 space-y-2.5">
                                                        <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#9A6206]">Needs your OK</p>
                                                        <p className="text-[13.5px] font-semibold">{msg.approval.summary}</p>
                                                        {msg.approval.state === 'pending' ? (
                                                            <div className="flex gap-2">
                                                                <button
                                                                    disabled={agentBusy}
                                                                    onClick={() => respondToAgentApproval(msg.id, 'approve')}
                                                                    className="flex-1 h-9 rounded-full bg-primary text-paper text-[13px] font-semibold hover:bg-primary-dark active:scale-[0.97] transition-[background-color,transform] duration-150 disabled:opacity-50"
                                                                >
                                                                    Approve
                                                                </button>
                                                                <button
                                                                    disabled={agentBusy}
                                                                    onClick={() => respondToAgentApproval(msg.id, 'deny')}
                                                                    className="flex-1 h-9 rounded-full bg-ink/[0.06] text-ink text-[13px] font-semibold hover:bg-ink/[0.1] active:scale-[0.97] transition-[background-color,transform] duration-150 disabled:opacity-50"
                                                                >
                                                                    Cancel
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <p className="text-[12px] font-semibold text-ink/55">{msg.approval.state === 'approved' ? 'Approved' : 'Cancelled'}</p>
                                                        )}
                                                    </div>
                                                )}
                                                {!msg.working && msg.text && (
                                                    <div className="flex items-center gap-2 text-[11px] text-ink/40 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
                                                        <span className="tabular-nums">{time}</span>
                                                        <button onClick={() => copy(msg.text, id)} className="inline-flex items-center gap-1 hover:text-ink rounded px-1 -mx-1 py-0.5" aria-label="Copy reply">
                                                            {copiedId === id ? <span className="text-primary font-semibold">Copied</span> : Icon.copy}
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}

                                {/* What you're saying right now, written as you speak */}
                                {showLive && (
                                    <div className="flex justify-end" aria-live="polite">
                                        <div className="max-w-[85%] rounded-2xl rounded-br-md border border-dashed border-primary/40 bg-primary/[0.04] px-3.5 py-2.5 text-[14px] leading-relaxed text-ink/70">
                                            {liveTranscript || (
                                                <span className="text-ink/45">{voicePhase === 'transcribing' ? 'Writing it down…' : 'Listening…'}</span>
                                            )}
                                            <span className="live-caret inline-block w-[2px] h-[1em] bg-primary align-[-2px] ml-0.5" />
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                        <div ref={messagesEndRef} />
                    </div>

                    {/* Composer */}
                    <div className="px-3 pb-3 pt-1.5 shrink-0 space-y-2">
                        {showError && (
                            <div role="alert" className="flex items-start gap-2 rounded-xl border border-error/25 bg-error/[0.05] px-3 py-2.5 text-[12.5px] leading-snug">
                                <span className="flex-1">{voiceError}</span>
                                <button onClick={() => setDismissedError(voiceError)} className="text-ink/50 hover:text-ink font-semibold shrink-0">Dismiss</button>
                            </div>
                        )}

                        {voiceOn && (
                            <div className="flex items-center gap-3 rounded-2xl bg-primary text-paper pl-3.5 pr-1.5 py-1.5">
                                <VoiceBars mode={voiceMode} />
                                <span className="flex-1 min-w-0 truncate text-[13px] font-semibold" aria-live="polite">{voiceLabel}</span>
                                {voiceMode === 'speaking' && (
                                    <button
                                        onClick={interruptSpeaking}
                                        className="h-8 px-3.5 rounded-full bg-paper text-primary-dark hover:bg-paper/90 text-[12.5px] font-bold active:scale-[0.97] transition-[background-color,transform] duration-150"
                                    >
                                        Stop
                                    </button>
                                )}
                                <button
                                    onClick={toggleMute}
                                    aria-pressed={micMuted}
                                    title={micMuted ? 'Unmute your microphone' : 'Mute your microphone'}
                                    className={`h-8 px-3.5 rounded-full text-[12.5px] font-semibold active:scale-[0.97] transition-[background-color,transform] duration-150 inline-flex items-center gap-1.5 ${micMuted ? 'bg-paper text-primary-dark hover:bg-paper/90' : 'bg-paper/15 hover:bg-paper/25'}`}
                                >
                                    {micMuted ? <MicOff size={14} aria-hidden /> : <Mic size={14} aria-hidden />}
                                    {micMuted ? 'Unmute' : 'Mute'}
                                </button>
                                <button
                                    onClick={toggleVoice}
                                    className="h-8 px-3.5 rounded-full bg-paper/15 hover:bg-paper/25 text-[12.5px] font-semibold active:scale-[0.97] transition-[background-color,transform] duration-150"
                                >
                                    End voice
                                </button>
                            </div>
                        )}

                        <div className="flex items-end gap-1.5 rounded-[22px] bg-well/70 border border-ink/[0.08] focus-within:border-primary/45 focus-within:bg-paper pl-4 pr-1.5 py-1.5 transition-colors duration-150">
                            <textarea
                                ref={inputRef}
                                rows={1}
                                value={textInput}
                                onChange={e => setTextInput(e.target.value)}
                                onKeyDown={e => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        send();
                                    }
                                }}
                                placeholder={voiceOn ? 'Speak, or type here…' : 'Message Bill Pro AI…'}
                                aria-label="Message Bill Pro AI"
                                className="flex-1 resize-none bg-transparent outline-none text-[14px] leading-[22px] py-[7px] placeholder:text-ink/40 max-h-[120px]"
                            />
                            <button
                                onClick={toggleVoice}
                                aria-pressed={voiceOn}
                                aria-label={voiceOn ? 'Turn voice off' : 'Talk to Bill Pro AI'}
                                title={voiceOn ? 'Turn voice off' : 'Talk'}
                                className={`h-9 w-9 shrink-0 rounded-full inline-flex items-center justify-center active:scale-[0.97] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${voiceOn ? 'bg-primary/12 text-primary' : 'text-ink/60 hover:text-ink hover:bg-ink/[0.06]'}`}
                            >
                                {Icon.mic}
                            </button>
                            <button
                                onClick={send}
                                disabled={!textInput.trim() || agentBusy}
                                aria-label="Send"
                                className="h-9 w-9 shrink-0 rounded-full bg-primary text-paper inline-flex items-center justify-center hover:bg-primary-dark active:scale-[0.97] transition-[background-color,transform,opacity] duration-150 disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                                {Icon.send}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
