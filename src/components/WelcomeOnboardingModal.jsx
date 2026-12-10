import { ShieldCheck, CreditCard, MessageSquare, Users, Wrench, Calendar, FileText, Sparkles } from 'lucide-react';

const ADMIN_ROLE_SET = new Set(['admin', 'owner', 'super_admin']);

export function WelcomeOnboardingModal({
  open,
  variant = 'client',
  firstName = '',
  accountNumber = '',
  role = 'technician',
  saving = false,
  onComplete,
}) {
  if (!open) return null;

  const isStaff = variant === 'staff';
  const normalizedRole = (role || 'technician').toLowerCase();
  const isStaffAdmin = ADMIN_ROLE_SET.has(normalizedRole);
  const roleLabel = normalizedRole === 'super_admin'
    ? 'Super Admin'
    : normalizedRole.charAt(0).toUpperCase() + normalizedRole.slice(1);

  const clientHighlights = [
    {
      icon: ShieldCheck,
      title: 'The Vault',
      desc: 'Access your verified property history, service logs, and one-click printable Certified Dossier.',
    },
    {
      icon: CreditCard,
      title: 'Plans, Hours & Billing',
      desc: 'Track banked labor hours, manage maintenance plans, and pay invoices securely via Stripe.',
    },
    {
      icon: MessageSquare,
      title: 'Requests & Messages',
      desc: 'Submit service requests anytime and check top-bar Messages & Notifications for live updates.',
    },
  ];

  const staffHighlights = isStaffAdmin
    ? [
        {
          icon: Users,
          title: 'CRM, Team & Billing',
          desc: 'Manage homeowner accounts, staff roles, invoices, and Stripe payments from one hub.',
        },
        {
          icon: FileText,
          title: 'Legacy Timesheets & Print Mailers',
          desc: 'Log weekly timesheets, auto-sync Vault records, and print official #10 window-envelope mailers.',
        },
        {
          icon: Wrench,
          title: 'Live Ops & Work Orders',
          desc: 'Monitor incoming leads, dispatch technicians, and respond to client chat threads in real time.',
        },
      ]
    : [
        {
          icon: Wrench,
          title: 'Work Orders & Field Sheets',
          desc: 'View assigned work orders, complete field checklists, and document completed repairs cleanly.',
        },
        {
          icon: Calendar,
          title: 'Dispatch Calendar',
          desc: 'Check scheduled visits, property access notes, and daily job assignments on the go.',
        },
        {
          icon: MessageSquare,
          title: 'Live Messages & Alerts',
          desc: 'Stay synced with dispatch updates and client inquiries from the top-bar message and alert menus.',
        },
      ];

  const items = isStaff ? staffHighlights : clientHighlights;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isStaff ? 'Welcome to Nailed It Command Center' : 'Welcome to Your Client Portal'}
      className="fixed inset-0 z-[340] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-5 print:hidden"
    >
      <div
        className="w-full max-w-lg bg-[#111111] border border-brand-gold/40 rounded-t-2xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
        style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-4 border-b border-white/10 bg-gradient-to-r from-[#18140e] via-[#121212] to-[#111111] shrink-0">
          <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-brand-gold/20 text-brand-gold border border-brand-gold/40">
              <Sparkles className="w-3 h-3" />
              <span>{isStaff ? 'Team Onboarding' : 'Welcome to Your Portal'}</span>
            </span>
            {!isStaff && accountNumber && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[#0A0A0A] text-brand-gold border border-brand-gold/30">
                #{accountNumber}
              </span>
            )}
            {isStaff && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                {roleLabel}
              </span>
            )}
          </div>
          <h2 className="text-xl sm:text-2xl font-heading font-bold uppercase tracking-wide text-white leading-tight break-words">
            {isStaff
              ? `Welcome${firstName ? `, ${firstName}` : ''}!`
              : `Welcome${firstName ? `, ${firstName}` : ''}!`}
          </h2>
          <p className="text-xs sm:text-sm text-[#CBD5E1] mt-1 leading-relaxed">
            {isStaff
              ? 'Your staff account is ready. Here is a quick look at your workspace:'
              : 'Your Nailed It Property Solutions portal is ready. Here is what you can do:'}
          </p>
        </div>

        {/* Highlights */}
        <div className="p-5 space-y-3 overflow-y-auto flex-1">
          {items.map(({ icon: Icon, title, desc }) => (
            <div
              key={title}
              className="bg-[#0A0A0A] border border-white/10 rounded-xl p-3.5 sm:p-4 flex items-start gap-3"
            >
              <div className="w-9 h-9 rounded-lg bg-brand-gold/15 border border-brand-gold/35 flex items-center justify-center text-brand-gold shrink-0 mt-0.5">
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-heading font-bold uppercase tracking-wider text-white">
                  {title}
                </h3>
                <p className="text-xs text-[#CBD5E1] mt-0.5 leading-relaxed">{desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* CTA */}
        <div className="px-5 pt-3 shrink-0 border-t border-white/10">
          <button
            type="button"
            disabled={saving}
            onClick={onComplete}
            className="w-full min-h-[44px] gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-sm py-3 px-6 rounded-xl hover:opacity-90 transition-opacity shadow-lg cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Opening...' : (isStaff ? 'Enter Command Center' : 'Get Started')}
          </button>
        </div>
      </div>
    </div>
  );
}
