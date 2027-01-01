// Public privacy policy (no login). Linked from Google's sign-in screen for
// "Connect Gmail", so it must explain exactly what Bill Pro does with Gmail.
import React from 'react';

const UPDATED = '1 January 2027';
const CONTACT = 'ecotrophystore@gmail.com';

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-2">
    <h2 className="text-base font-bold text-ink">{title}</h2>
    <div className="space-y-2 text-sm leading-relaxed text-ink/80">{children}</div>
  </section>
);

export default function Privacy() {
  return (
    <div className="min-h-screen bg-surface px-4 py-10">
      <article className="mx-auto max-w-2xl space-y-6 rounded-card bg-paper p-6 shadow-card sm:p-8">
        <header className="flex items-center gap-3">
          <img src="/icons/icon-192.png" alt="" className="h-10 w-10 rounded-xl" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-secondary">EcoTrophy Innovations</p>
            <h1 className="text-xl font-bold text-ink">Bill Pro privacy policy</h1>
            <p className="text-xs text-secondary">Last updated {UPDATED}</p>
          </div>
        </header>

        <p className="text-sm leading-relaxed text-ink/80">
          Bill Pro is the internal business app of EcoTrophy Innovations, used by our own staff to manage enquiries,
          quotations, invoices, production, vendors and attendance. It is not offered to the public.
        </p>

        <Section title="What we collect">
          <p>For staff accounts: name, work email or phone number, role, team and the work you record in the app.</p>
          <p>For attendance: check-in and check-out times, the location at those two moments, and a selfie taken at check-in. Selfies are deleted automatically after 90 days.</p>
          <p>For customers and vendors: the business details they share with us for orders, quotations, invoices and vendor registration.</p>
        </Section>

        <Section title="Gmail: what Bill Pro does and does not do">
          <p>Staff can choose to connect their own Gmail so emails they write in Bill Pro (for example a quotation to a customer) go out from their own address.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Bill Pro asks Google only for permission to <b>send email on your behalf</b> (the <code>gmail.send</code> scope) and to know which address is connected.</li>
            <li>Bill Pro <b>never reads, searches, deletes or changes</b> anything in your inbox.</li>
            <li>An email is sent only when you press Send in Bill Pro. A short record (to, subject, time) is saved on the related customer's history.</li>
            <li>Your Google access is stored encrypted on our servers and is never shown in any browser or shared with anyone.</li>
            <li>You can disconnect at any time in Bill Pro (My account → Gmail → Disconnect) or in your Google Account settings; Bill Pro then deletes the stored access.</li>
          </ul>
          <p>
            Bill Pro's use and transfer of information received from Google APIs adheres to the{' '}
            <a className="font-semibold text-primary underline" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>,
            including the Limited Use requirements. We do not use Gmail data for advertising, do not sell it, and do not use it to train AI models.
          </p>
        </Section>

        <Section title="Who can see your data">
          <p>Only EcoTrophy staff whose role needs it, as set by our administrator. Salary and attendance details are limited to HR and admin. We do not sell personal data.</p>
          <p>Data is stored on Google Cloud / Firebase (India region where available). We use trusted service providers only to run the app (for example Google for hosting and email, Meta for WhatsApp business messages).</p>
        </Section>

        <Section title="Your choices">
          <p>You can ask us to correct or delete your personal data, subject to records we must keep by law (such as tax invoices). When staff leave, their account is closed.</p>
        </Section>

        <Section title="Contact">
          <p>EcoTrophy Innovations · <a className="font-semibold text-primary underline" href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
        </Section>
      </article>
    </div>
  );
}
