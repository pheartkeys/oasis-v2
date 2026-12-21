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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
      onClick={handleClose}
    >
      <div
        data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="oasis-glass w-full max-w-[490px] rounded-[22px] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-300">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-white">Partner With Oasis</h2>
              <p className="text-[11px] text-zinc-400">Cartridges, consortium onboarding &amp; verified local offers</p>
            </div>
          </div>
          <button type="button" onClick={handleClose} aria-label="Close partner inquiry modal"
            className="rounded-full bg-white/10 p-1.5 text-zinc-200 hover:bg-white/20 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        {receipt ? (
          <div data-testid="partner-inquiry-receipt" className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 space-y-2.5 text-[12px]">
            <div className="flex items-center gap-2 text-emerald-300 font-semibold text-[13px]">
              <CheckCircle2 className="h-4 w-4" /> Inquiry Logged
            </div>
            <p className="text-zinc-200">
              Thank you, <span className="font-semibold text-white">{receipt.organizationName}</span>. Our partnerships desk will respond to{' '}
              <span className="font-mono-tabular text-amber-200">{receipt.contactEmail}</span>.
            </p>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-black/35 border border-white/10 p-2.5 text-[11px]">
              <div>
                <div className="text-zinc-400">Reference</div>
                <div className="font-mono-tabular font-semibold text-amber-300">{receipt.confirmationCode}</div>
              </div>
              <div>
                <div className="text-zinc-400">Track</div>
                <div className="text-zinc-200 truncate">{receipt.partnerType}</div>
              </div>
            </div>
            <button type="button" onClick={handleClose} className="w-full rounded-xl oasis-amber-btn py-2 text-[12px] cursor-pointer">Done</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3 text-[12px]">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-zinc-300">Partnership Track</span>
              <select value={partnerType} onChange={(e) => setPartnerType(e.target.value as PartnerInquiryType)}
                className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-zinc-100 focus:outline-none focus:border-amber-400/60">
                {PARTNER_TYPES.map((t) => <option key={t} value={t} className="bg-[#12141C] text-zinc-100">{t}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-zinc-300">Organization Name</span>
              <input type="text" value={organizationName} onChange={(e) => setOrganizationName(e.target.value)}
                placeholder="e.g. Pacific Coast Luxury Advisors"
                className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/60" />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-zinc-300">Contact Email</span>
              <div className="relative">
                <Mail className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="partners@organization.com"
                  className="w-full rounded-xl bg-black/45 border border-white/15 pl-8 pr-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/60" />
              </div>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-zinc-300">Program Details (Optional)</span>
              <textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)}
                placeholder="Share inventory footprint, consortium affiliation, or cartridge goals..."
                className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/60 resize-none" />
            </label>
            {error && <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">{error}</div>}
            <button type="submit" data-testid="partner-inquiry-submit-btn" className="w-full rounded-xl oasis-amber-btn py-2.5 text-[12.5px] cursor-pointer">
              Submit Partner Inquiry
            </button>
          </form>
        )}
      </div>
    </div>
  );
});
