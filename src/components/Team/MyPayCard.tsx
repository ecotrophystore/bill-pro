// My account: my own work type and pay, read-only. Only HR, admin and I can see it.
import React, { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { Card, FactList } from '../CRM/LeadWorkTabs';
import { watchPay } from '../../services/payService';
import { WEEKDAY_LABEL, WORK_TYPE_LABEL, daysToContractEnd, maskAccount, monthlyNet, payLine, type PayRecord } from '../../utils/pay';
import { istDate } from '../../utils/attendance';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export function MyPayCard({ uid }: { uid: string }) {
  const [p, setP] = useState<PayRecord | null | undefined>(undefined);
  const [today] = useState(() => istDate(Date.now()));
  useEffect(() => watchPay(uid, setP), [uid]);
  if (p === undefined) return null;

  const deductions = p ? p.pf + p.esi + p.tds + p.other_deduction : 0;
  const daysLeft = p ? daysToContractEnd(p, today) : undefined;

  return (
    <Card title="My work and pay" subtitle="Only you, HR and admin can see this. Ask HR if anything looks wrong.">
      {!p ? (
        <p className="flex items-center gap-2 text-sm text-secondary"><Lock size={14} /> HR hasn't added your pay details yet.</p>
      ) : (
        <FactList
          facts={[
            { label: 'Work type', value: WORK_TYPE_LABEL[p.work_type] },
            { label: 'Pay', value: payLine(p) },
            ...(p.work_type === 'full_time' ? [{ label: 'Take-home (full month)', value: inr(monthlyNet(p)) }, { label: 'Leave days per year', value: String(p.leave_days_per_year) }] : []),
            ...(p.work_type === 'contract' ? [{ label: 'Contract', value: `${p.contract_start} to ${p.contract_end}${daysLeft !== undefined && daysLeft >= 0 ? ` (${daysLeft} days left)` : ''}` }] : []),
            { label: 'Weekly off', value: p.work_type === 'contract' ? undefined : p.weekly_off.map((d) => WEEKDAY_LABEL[d]).join(', ') || undefined },
            { label: 'Deductions per month', value: deductions ? `${inr(deductions)} (PF ${inr(p.pf)}, ESI ${inr(p.esi)}, TDS ${inr(p.tds)}${p.other_deduction ? `, other ${inr(p.other_deduction)}` : ''})` : undefined },
            { label: 'Salary account', value: p.account_number ? `${p.bank_name ? `${p.bank_name} ` : ''}${maskAccount(p.account_number)}` : undefined },
          ]}
        />
      )}
    </Card>
  );
}
