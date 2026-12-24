import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Mail, X } from 'lucide-react';
import { useLayer11Store, type PartnerInquiryRecord, type PartnerInquiryType } from '../../state/useLayer11Store';

const PARTNER_TYPES: readonly PartnerInquiryType[] = [
  'Hospitality Brand / Vacation Club Cartridge',
  'Travel Agency / Consortium',
  'Local Business / P2P Offer',
];

export const PartnerInquiryModal = React.memo(function PartnerInquiryModal() {
  const open = useLayer11Store((s) => s.partnerInquiryOpen);
  const setOpen = useLayer11Store((s) => s.setPartnerInquiryOpen);
  const submitPartnerInquiry = useLayer11Store((s) => s.submitPartnerInquiry);

  const [partnerType, setPartnerType] = useState<PartnerInquiryType>(PARTNER_TYPES[0]);
  const [organizationName, setOrganizationName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PartnerInquiryRecord | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  if (!open) return null;

  const handleClose = () => { setError(null); setReceipt(null); setOpen(false); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!organizationName.trim()) { setError('Organization name is required.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) { setError('Please enter a valid contact email.'); return; }
    setError(null);
    setReceipt(submitPartnerInquiry({ partnerType, organizationName, contactEmail, message }));
    setOrganizationName('');
    setContactEmail('');
    setMessage('');
  };

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Partner With Oasis" data-testid="partner-inquiry-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-4"
      onClick={handleClose}
    >
      <div
        data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="oasis-glass w-full max-w-[490px] rounded-[22px] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-ink/[0.07] border border-line-strong text-ink">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-ink">Partner With Oasis</h2>
              <p className="text-[12px] text-muted">Cartridges, consortium onboarding &amp; verified local offers</p>
            </div>
          </div>
          <button type="button" onClick={handleClose} aria-label="Close partner inquiry modal"
            className="rounded-full bg-ink/[0.06] p-1.5 text-ink hover:bg-ink/10 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        {receipt ? (
          <div data-testid="partner-inquiry-receipt" className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 space-y-2.5 text-[13px]">
            <div className="flex items-center gap-2 text-emerald-800 font-semibold text-[14px]">
              <CheckCircle2 className="h-4 w-4" /> Inquiry Logged
            </div>
            <p className="text-ink">
              Thank you, <span className="font-semibold text-ink">{receipt.organizationName}</span>. Our partnerships desk will respond to{' '}
              <span className="font-mono-tabular text-ink">{receipt.contactEmail}</span>.
            </p>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface border border-line p-2.5 text-[12px]">
              <div>
                <div className="text-muted">Reference</div>
                <div className="font-mono-tabular font-semibold text-ink">{receipt.confirmationCode}</div>
              </div>
              <div>
                <div className="text-muted">Track</div>
                <div className="text-ink truncate">{receipt.partnerType}</div>
              </div>
            </div>
            <button type="button" onClick={handleClose} className="w-full rounded-xl btn-primary py-2 text-[13px] cursor-pointer">Done</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3 text-[13px]">
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-ink-soft">Partnership Track</span>
              <select value={partnerType} onChange={(e) => setPartnerType(e.target.value as PartnerInquiryType)}
                className="w-full rounded-xl bg-surface border border-line-strong px-3 py-2 text-ink focus:outline-none focus:border-ink">
                {PARTNER_TYPES.map((t) => <option key={t} value={t} className="bg-surface text-ink">{t}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-ink-soft">Organization Name</span>
              <input type="text" value={organizationName} onChange={(e) => setOrganizationName(e.target.value)}
                placeholder="e.g. Pacific Coast Luxury Advisors"
                className="w-full rounded-xl bg-surface border border-line-strong px-3 py-2 text-ink placeholder:text-muted focus:outline-none focus:border-ink" />
            </label>
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-ink-soft">Contact Email</span>
              <div className="relative">
                <Mail className="h-3.5 w-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="partners@organization.com"
                  className="w-full rounded-xl bg-surface border border-line-strong pl-8 pr-3 py-2 text-ink placeholder:text-muted focus:outline-none focus:border-ink" />
              </div>
            </label>
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-ink-soft">Program Details (Optional)</span>
              <textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)}
                placeholder="Share inventory footprint, consortium affiliation, or cartridge goals..."
                className="w-full rounded-xl bg-surface border border-line-strong px-3 py-2 text-ink placeholder:text-muted focus:outline-none focus:border-ink resize-none" />
            </label>
            {error && <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-[12px] text-rose-800">{error}</div>}
            <button type="submit" data-testid="partner-inquiry-submit-btn" className="w-full rounded-xl btn-primary py-2.5 text-[14px] cursor-pointer">
              Submit Partner Inquiry
            </button>
          </form>
        )}
      </div>
    </div>
  );
});
