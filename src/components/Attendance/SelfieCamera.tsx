// Live front-camera selfie for check-in. Only a photo taken right now is
// accepted; there is no gallery upload.
import React, { useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, X } from 'lucide-react';
import { PrimaryButton, QuietButton } from '../CRM/LeadWorkTabs';

export const SelfieCamera: React.FC<{ title: string; busy?: boolean; onCapture: (photo: Blob) => void; onCancel: () => void }> = ({ title, busy, onCapture, onCancel }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState(() => (typeof navigator !== 'undefined' && !navigator.mediaDevices ? 'This browser cannot open the camera.' : ''));
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } }, audio: false })
      .then((stream) => {
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; void videoRef.current.play(); }
      })
      .catch(() => setError('Camera blocked. Allow camera for Bill Pro in your phone settings, then try again.'));
    return () => { cancelled = true; streamRef.current?.getTracks().forEach((t) => t.stop()); };
  }, []);

  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);

  const take = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const size = Math.min(v.videoWidth, v.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = 480; canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Mirror like the preview, centre-crop to a square.
    ctx.translate(480, 0); ctx.scale(-1, 1);
    ctx.drawImage(v, (v.videoWidth - size) / 2, (v.videoHeight - size) / 2, size, size, 0, 0, 480, 480);
    canvas.toBlob((b) => b && setShot({ blob: b, url: URL.createObjectURL(b) }), 'image/jpeg', 0.75);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-sm rounded-t-card bg-paper p-4 shadow-card sm:rounded-card">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-ink">{title}</h3>
          <button type="button" onClick={onCancel} className="text-secondary hover:text-ink" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="relative aspect-square overflow-hidden rounded-card bg-ink">
          {error ? (
            <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/90">{error}</p>
          ) : shot ? (
            <img src={shot.url} alt="Your selfie" className="h-full w-full object-cover" />
          ) : (
            <video ref={videoRef} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
          )}
        </div>
        <div className="mt-3 flex justify-between gap-2">
          {shot ? (
            <>
              <QuietButton onClick={() => setShot(null)} disabled={busy}><RotateCcw size={14} aria-hidden /> Retake</QuietButton>
              <PrimaryButton onClick={() => onCapture(shot.blob)} disabled={busy}>{busy ? 'Saving…' : 'Use this photo'}</PrimaryButton>
            </>
          ) : (
            <>
              <QuietButton onClick={onCancel}>Cancel</QuietButton>
              <PrimaryButton onClick={take} disabled={!!error}><Camera size={14} aria-hidden /> Take selfie</PrimaryButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
