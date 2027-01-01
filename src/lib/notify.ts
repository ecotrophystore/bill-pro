// Toasts instead of browser notify.info(). See DESIGN.md → Feedback.
import toast from 'react-hot-toast';

const base = { style: { borderRadius: '16px', background: '#FBF7F1', color: '#1F2E2D', fontSize: '14px', fontWeight: 500 } };

export const notify = {
  success: (msg: string) => toast.success(msg, { ...base, iconTheme: { primary: '#006766', secondary: '#FBF7F1' } }),
  error: (msg: string) => toast.error(msg, { ...base, duration: 6000, iconTheme: { primary: '#D32F2F', secondary: '#FBF7F1' } }),
  info: (msg: string) => toast(msg, { ...base, duration: 5000 }),
};
