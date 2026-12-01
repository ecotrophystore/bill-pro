import React from 'react';
import { useLocation } from 'react-router-dom';
import { useAi } from '../../contexts/AiContext';
import { Mic, Sparkles } from 'lucide-react';

export const VoiceAssistantButton: React.FC = () => {
    const { toggleAi, isOpen } = useAi();
    const location = useLocation();

    if (isOpen) return null;

    // Hide floating button on invoice and document generation/edit pages
    // so it does not block the "Generate Invoice" / primary action buttons
    const isDocFormPage = [
        '/invoices/new',
        '/invoices/edit',
        '/quotations/new',
        '/quotations/edit',
        '/proforma-invoices/new',
        '/proforma-invoices/edit',
        '/cash-memos/new',
        '/cash-memos/edit',
        '/purchases/new',
        '/purchases/edit',
        '/whatsapp-automation',
    ].some((path) => location.pathname.startsWith(path));

    if (isDocFormPage) return null;

    return (
        <div className="fixed bottom-20 md:bottom-5 right-3 md:right-5 z-40 group flex items-center">
            {/* Hover Tooltip */}
            <div className="mr-2 px-2.5 py-1 bg-surface-darker/90 text-surface text-[11px] font-semibold rounded-lg shadow-md pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 whitespace-nowrap hidden sm:block">
                Ask Bill Pro
            </div>

            <button
                onClick={toggleAi}
                aria-label="Ask Bill Pro AI Assistant"
                title="Ask Bill Pro AI Assistant"
                className="w-10 h-10 sm:w-11 sm:h-11 !p-0 !rounded-full neo-btn-primary flex items-center justify-center shadow-lg transition-transform hover:scale-110 active:scale-95 text-surface focus:outline-none"
            >
                <div className="relative flex items-center justify-center">
                    <Mic className="w-4 h-4 sm:w-5 sm:h-5 text-surface" />
                    <Sparkles className="w-2.5 h-2.5 text-amber-300 absolute -top-1 -right-1.5 animate-pulse" />
                </div>
            </button>
        </div>
    );
};
