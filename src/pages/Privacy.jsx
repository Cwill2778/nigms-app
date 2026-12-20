import useScrollReveal from '../hooks/useScrollReveal';
import usePageMeta from '../hooks/usePageMeta';
import { SITE_CONFIG } from '../config/site';

function Privacy() {
  useScrollReveal();
  usePageMeta(
    'Privacy Policy | Nailed It Property Solutions',
    'Review the privacy policy and data security practices of Nailed It Property Solutions LLC in Rome, GA.'
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-16 page-fade-in text-white">
      <section className="text-center mb-16 reveal">
        <h1 className="text-4xl md:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6">
          Privacy Policy
        </h1>
        <div className="h-1 w-20 bg-brand-gold mx-auto mb-6"></div>
        <p className="text-lg text-[#CBD5E1] max-w-2xl mx-auto">
          How Nailed It Property Solutions protects your personal, property, and billing information.
        </p>
      </section>

      <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal space-y-8 leading-relaxed text-sm text-[#e2e8f0]">
        <div className="border-b border-white/10 pb-4">
          <p className="text-xs text-brand-gold font-number uppercase tracking-widest">
            Last Updated: December 2026 &bull; Nailed It Property Solutions LLC
          </p>
        </div>

        <div>
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">1. Information We Collect</h2>
          <p className="mb-2">
            When you register for an account, request service via &ldquo;Budget Estimator,&rdquo; or enroll in a maintenance subscription, we collect:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-[#CBD5E1]">
            <li><strong>Contact Details:</strong> Your name, email address, and telephone number.</li>
            <li><strong>Property Information:</strong> Residential or commercial service addresses, gate codes, and access notes.</li>
            <li><strong>Maintenance Records &amp; Assets:</strong> Equipment model/serial numbers, service history, and uploaded diagnostic photos.</li>
            <li><strong>Billing Data:</strong> Payment details are processed securely and tokenized directly by Stripe; we never store raw credit card numbers on our servers.</li>
          </ul>
        </div>

        <div>
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">2. How We Use Your Information</h2>
          <p className="mb-2">Your information is used strictly to deliver and verify property services, including:</p>
          <ul className="list-disc pl-5 space-y-1 text-[#CBD5E1]">
            <li>Dispatching certified technicians to your address for scheduled appointments.</li>
            <li>Tracking and maintaining your property&apos;s permanent maintenance log (The Vault).</li>
            <li>Communicating quote estimates, work order status changes, and invoices.</li>
            <li>Fulfilling subscription preventative care schedules.</li>
          </ul>
        </div>

        <div>
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">3. We Never Sell Your Data</h2>
          <p>
            Nailed It Property Solutions maintains a strict zero-sale policy. We do not sell, rent, license, or monetize your personal details, property logs, or photos to third-party data brokers, marketers, or advertisers under any circumstances.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">4. Data Security &amp; Trusted Processors</h2>
          <p>
            All account authentication and database transmissions are secured using enterprise-grade TLS 1.3 encryption and Row-Level Security (RLS) protocols via <strong className="text-white">Supabase</strong>, hosted on <strong className="text-white">Vercel</strong>, with payments tokenized directly by <strong className="text-white">Stripe</strong>. Property Vault records and uploaded diagnostic photos are stored in private buckets protected by time-limited signed URLs, restricted solely to you and authorized Nailed It service personnel.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">5. Property Access &amp; Gate Code Privacy</h2>
          <p>
            Gate codes, lockbox details, alarm notes, and interior diagnostic photos submitted via work orders or property profiles are restricted by role-based access controls, used solely for service dispatch and your verified property records (The Vault), and are never sold or shared with third parties.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">6. Cookies &amp; Session Storage</h2>
          <p>
            We use essential cookies and browser session/local storage strictly for secure authentication (Supabase), payment processing and fraud prevention (Stripe), and core site functionality (such as remembering dismissed notices or active portal preferences).
          </p>
        </div>

        <div>
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">7. Your Rights &amp; Account Control</h2>
          <p>
            You retain the right to review, update, or remove your registered properties and equipment assets at any time through your Customer Command Portal. To request complete deletion of your account and service records, contact our privacy officer at <a href="mailto:info@naileditpropertysolutions.com" className="text-brand-gold hover:underline">info@naileditpropertysolutions.com</a>.
          </p>
        </div>

        <div id="security" className="scroll-mt-24 space-y-3">
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">8. Data Security, Photo Privacy &amp; Access Controls</h2>
          <p>
            <strong className="text-white">Automatic Photo Metadata Scrubbing:</strong> Every image uploaded through our public estimate forms, the Client Portal, or technician service logs is automatically stripped of hidden EXIF, GPS location coordinates, and camera/device metadata before storage. Private client-uploaded photos are tagged internally for account matching only and are never published publicly.
          </p>
          <p>
            <strong className="text-white">Private Storage, Expiring Links &amp; Access Auditing:</strong> Client home photos, diagnostic uploads, and Vault records are stored in private, access-controlled storage, viewed only through temporary expiring links, and monitored with internal access logging to guard against unauthorized viewing.
          </p>
          <p>
            <strong className="text-white">Gate &amp; Property Access Code Minimization:</strong> Gate codes, lockbox details, and entry instructions are restricted to active service dispatch and are automatically hidden once a work order is completed.
          </p>
          <p>
            <strong className="text-white">Encryption, Passwords &amp; Payment Isolation:</strong> All traffic is protected by sitewide HTTPS encryption, strong password requirements, self-serve account and data deletion options in Settings, and Stripe-only payment processing—Nailed It Property Solutions LLC never sees or stores your payment card numbers.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">9. Contact Our Team</h2>
          <p className="text-xs text-[#CBD5E1] font-number">
            Nailed It Property Solutions LLC<br />
            {SITE_CONFIG.addressDisplay} &bull; {SITE_CONFIG.serviceArea}<br />
            Phone: <a href="tel:+17062378184" className="text-brand-gold hover:underline">(706) 237-8184</a><br />
            Email: <a href="mailto:info@naileditpropertysolutions.com" className="text-brand-gold hover:underline">info@naileditpropertysolutions.com</a>
          </p>
        </div>
      </section>
    </div>
  );
}

export default Privacy;
