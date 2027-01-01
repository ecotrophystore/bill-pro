// Send email from the signed-in person's own Gmail (see functions/src/team/gmail.ts).
import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';

export type EmailAttachment = { filename: string; mimeType: string; base64: string };
export type OutgoingEmail = { to: string[]; cc?: string[]; subject: string; text: string; html?: string; attachments?: EmailAttachment[]; leadId?: string };

export async function startGmailConnect() {
  const res = await httpsCallable<unknown, { url: string }>(functions, 'gmailAuthUrl')();
  window.location.assign(res.data.url);
}

export async function disconnectGmail() {
  await httpsCallable(functions, 'gmailDisconnect')();
}

export async function sendFromMyGmail(email: OutgoingEmail) {
  const res = await httpsCallable<OutgoingEmail, { ok: boolean; id?: string }>(functions, 'sendFromMyGmail', { timeout: 120_000 })(email);
  return res.data;
}

export function fileToAttachment(file: File | Blob, filename: string): Promise<EmailAttachment> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve({ filename, mimeType: file.type || 'application/octet-stream', base64: String(r.result).split(',')[1] || '' });
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}
