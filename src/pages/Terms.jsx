import useScrollReveal from '../hooks/useScrollReveal';
import usePageMeta from '../hooks/usePageMeta';
import { SITE_CONFIG } from '../config/site';

export const CURRENT_TERMS_VERSION = '2026-12';

function Terms() {
  useScrollReveal();
  usePageMeta(
    'Terms of Use & Policy Updates | Nailed It Property Solutions',
    'Review the terms of use, service policies, warranty disclosures, and legal terms for Nailed It Property Solutions in Rome, GA.'
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-16 page-fade-in">
      <section className="text-center mb-16 reveal">
        <h1 className="text-4xl md:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6">Terms &amp; Policies</h1>
        <p className="text-lg text-[#CBD5E1] max-w-2xl mx-auto mb-4">
          This page contains all legal terms, policies, and disclosures governing
          your use of the Nailed It Property Solutions LLC website, customer portal, and property services.
        </p>
        <span className="inline-block text-xs font-mono uppercase tracking-widest text-brand-gold bg-brand-gold/10 border border-brand-gold/30 px-3 py-1 rounded-full">
          Effective Version: {CURRENT_TERMS_VERSION}
        </span>
      </section>

      <div className="space-y-12">
        {/* General Website Terms */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">
            General Website Terms of Use
          </h2>
          <p className="text-sm text-[#CBD5E1] font-number tracking-widest uppercase mb-6">Effective Date: December 2026</p>

          <div className="space-y-5 text-[#e2e8f0] leading-relaxed text-sm md:text-base">
            <p>
              <strong className="text-white">1. Acceptance of Terms:</strong> By accessing or using naileditpropertysolutions.com (the &ldquo;Site&rdquo;), you agree to be bound by these Terms of Use and all applicable laws of the State of Georgia. If you do not agree, please discontinue use of the Site.
            </p>
            <p>
              <strong className="text-white">2. Permitted Use &amp; Intellectual Property:</strong> All content, logos, photography, service logs, and software on this Site are the property of Nailed It Property Solutions LLC. You may not copy, scrape, redistribute, or use Site materials for commercial purposes without prior written consent.
            </p>
            <p>
              <strong className="text-white">3. Service Area &amp; Mailing Address:</strong> Unless otherwise arranged in writing, field services are provided within {SITE_CONFIG.serviceArea} and surrounding communities. Official mailing address: {SITE_CONFIG.addressDisplay}.
            </p>
          </div>
        </section>

        {/* Account Terms */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">
            Customer Portal &amp; Account Terms
          </h2>
          <div className="space-y-5 text-[#e2e8f0] leading-relaxed text-sm md:text-base">
            <p>
              <strong className="text-white">1. Account Responsibility:</strong> You are responsible for maintaining the confidentiality of your portal login credentials and for all activity conducted under your account.
            </p>
            <p>
              <strong className="text-white">2. Accurate Property Details:</strong> Property owners and landlords agree to provide accurate service addresses, access instructions, and safety disclosures (such as pets, gate codes, or known hazards) before technician dispatch.
            </p>
            <p>
              <strong className="text-white">3. Verified Service Logs:</strong> Digital maintenance dossiers and audit barcodes reflect work performed and documented by Nailed It Property Solutions LLC at the time of service.
            </p>
          </div>
        </section>

        {/* Service & Cancellation Terms */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">
            Service, Estimate &amp; Cancellation Terms
          </h2>
          <div className="space-y-5 text-[#e2e8f0] leading-relaxed text-sm md:text-base">
            <p>
              <strong className="text-white">1. Estimates &amp; Evaluation Fee:</strong> Over-the-phone estimates that do not require an onsite visit are free. Onsite evaluations carry a <span className="font-number">$100</span> evaluation fee, which is credited in full toward your final bill if you approve the work within <span className="font-number">30</span> days.
            </p>
            <p>
              <strong className="text-white">2. Scheduling &amp; Rescheduling:</strong> We kindly request at least <span className="font-number">24</span> hours&rsquo; notice to reschedule or cancel a standard appointment. Repeated last-minute cancellations or missed-access visits may incur a trip charge.
            </p>
            <p>
              <strong className="text-white">3. Maintenance Subscriptions &amp; Labor Blocks:</strong> Subscriptions (Core $49/mo, Advanced $129/mo with <span className="font-number">5</span> annual hrs, Premier $199/mo with <span className="font-number">8</span> annual hrs) operate month-to-month with no long-term lock-in and may be canceled with <span className="font-number">30</span> days&rsquo; notice. Unused annual subscription labor allotments do not roll over past your annual cycle, whereas pre-purchased Discounted Labor Blocks (<span className="font-number">5/10/20</span> hrs) remain valid for <span className="font-number">12</span> months from purchase. Replacement parts and specialty materials are billed separately at-cost or as quoted prior to installation.
            </p>
          </div>
        </section>

        {/* Warranty & Liability */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">
            Workmanship Warranty &amp; Liability Disclosures
          </h2>
          <div className="space-y-5 text-[#e2e8f0] leading-relaxed text-sm md:text-base">
            <p>
              <strong className="text-white">1. 90-Day Workmanship Warranty:</strong> Nailed It Property Solutions LLC warrants its repair labor against defects in workmanship for <span className="font-number">90</span> days from the date of completion under normal residential use. Parts and appliances are covered by their respective manufacturer warranties.
            </p>
            <p>
              <strong className="text-white">2. Exclusions:</strong> This warranty does not cover damage caused by pre-existing structural failures, customer misuse, severe weather, acts of nature, or unauthorized third-party modifications.
            </p>
            <p>
              <strong className="text-white">3. Limitation of Liability &amp; Governing Law:</strong> To the fullest extent permitted by Georgia law, our total liability for any claim arising out of services rendered shall not exceed the amount paid by the Customer for the specific work order giving rise to the claim, and in no event shall Nailed It Property Solutions LLC be liable for indirect, incidental, or consequential damages. These Terms are governed by the laws of the State of Georgia, with exclusive venue in Floyd County, Georgia.
            </p>
          </div>
        </section>

        {/* Pre-Existing Conditions & Hidden Damage */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">
            Pre-Existing Conditions, Hidden Damage &amp; Client-Supplied Materials
          </h2>
          <div className="space-y-5 text-[#e2e8f0] leading-relaxed text-sm md:text-base">
            <p>
              <strong className="text-white">1. Hidden or Pre-Existing Conditions:</strong> Estimates cover visible, accessible conditions at the time of inspection. If previously concealed damage (such as wood rot, mold, water intrusion, lead paint, or asbestos) is uncovered during work, we will pause, document the finding, and present a revised scope or referral before proceeding.
            </p>
            <p>
              <strong className="text-white">2. Manufacturer Defects &amp; Client-Supplied Materials:</strong> Manufacturer defects in appliances, fixtures, or parts are governed solely by the manufacturer&rsquo;s warranty. When clients supply their own fixtures or materials, Nailed It Property Solutions LLC warrants only the installation workmanship and assumes no liability for defects, missing hardware, or incompatibility in client-supplied items.
            </p>
          </div>
        </section>

        {/* Safe Workspace & Unattended Entry */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">
            Safe Workspace, Technician Discretion &amp; Unattended Entry
          </h2>
          <div className="space-y-5 text-[#e2e8f0] leading-relaxed text-sm md:text-base">
            <p>
              Clients agree to provide a safe, accessible work area with active utilities (water/power as needed) and secured pets. Our technicians reserve the right to pause or decline work if unsafe, unsanitary, or hazardous conditions are encountered. Where the client provides gate codes, lockbox access, or written entry instructions for an unattended visit, the client expressly authorizes entry during the scheduled service window.
            </p>
          </div>
        </section>

        {/* Refund & Cancellation Policy */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">
            Refund &amp; Cancellation Policy
          </h2>
          <div className="space-y-5 text-[#e2e8f0] leading-relaxed text-sm md:text-base">
            <p>
              <strong className="text-white">1. Maintenance Subscriptions:</strong> Subscriptions renew monthly until canceled via the Client Portal (<em>Billing &rarr; Manage Payment Methods</em>) or by emailing{' '}
              <a href={`mailto:${SITE_CONFIG.email}`} className="text-brand-gold hover:underline">{SITE_CONFIG.email}</a>{' '}
              prior to the next billing date. Partial months are non-refundable; active plan benefits remain available through the end of the current paid billing cycle. Unused annual banked labor hours do not convert to cash upon cancellation.
            </p>
            <p>
              <strong className="text-white">2. Prepaid Discounted Labor Blocks (5-Hour, 10-Hour, 20-Hour):</strong> Valid for <span className="font-number">12</span> months from the purchase date. Unused labor blocks may be refunded within <span className="font-number">14</span> days of purchase if zero hours have been redeemed; partially used or expired blocks are non-refundable.
            </p>
          </div>
        </section>

        {/* Insurance & Professional Coverage */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">
            Insurance &amp; Professional Coverage
          </h2>
          <div className="space-y-5 text-[#e2e8f0] leading-relaxed text-sm md:text-base">
            <p>
              Nailed It Property Solutions LLC maintains an active <strong className="text-white font-number">$1,000,000 Commercial General Liability + Contractors Errors &amp; Omissions policy</strong> (backed by Next Insurance), with Certificates of Insurance (COIs) available upon request for homeowners, landlords, and property managers.
            </p>
          </div>
        </section>

        {/* Georgia Service Scope & Trade Coordination */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">
            Georgia Service Scope &amp; Trade Coordination
          </h2>
          <div className="space-y-5 text-[#e2e8f0] leading-relaxed text-sm md:text-base">
            <p>
              Nailed It Property Solutions LLC provides residential preventative maintenance, property diagnostics, and non-structural/non-life-safety repair services in accordance with Georgia law (O.C.G.A. &sect; 43-41). When a project requires permitted plumbing, electrical, HVAC, low-voltage, or structural contracting work, Nailed It Property Solutions LLC coordinates with properly licensed and insured Georgia trade contractors.
            </p>
          </div>
        </section>

        {/* Property Access, Authorization & Photo Documentation */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">
            Property Access, Landlord/Tenant Authorization &amp; Photo Documentation
          </h2>
          <div className="space-y-5 text-[#e2e8f0] leading-relaxed text-sm md:text-base">
            <p>
              The client (or listed Authorized Contact / Co-Owner) warrants that they have full legal authority to grant property entry and approve maintenance work, agrees to secure all pets during scheduled visits, and consents to before-and-after project photography for your private Property Vault dossier. Any public marketing use of project photos requires separate permission or may be opted out at any time by emailing{' '}
              <a href={`mailto:${SITE_CONFIG.email}`} className="text-brand-gold hover:underline">{SITE_CONFIG.email}</a>.
            </p>
            <div className="pt-4 border-t border-white/10">
              <h3 className="text-base md:text-lg font-heading font-bold uppercase tracking-wide text-brand-gold mb-2">
                Verified Proof-of-Work &amp; Private Client Media
              </h3>
              <p className="mb-3">
                Proof-of-work photos uploaded by Nailed It Property Solutions technicians to a client&apos;s Vault carry burned-in Eastern Time (<span className="font-number">MM/DD/YY @ HH:MM</span>) and Technician Employee ID verification stamps—with all hidden GPS and device metadata removed—to preserve record integrity for warranty claims, insurance documentation, and certified property dossiers.
              </p>
              <p>
                Client-submitted repair and diagnostic photos remain strictly private to the client&apos;s account and internal dispatch, and are never used for public marketing without explicit client permission.
              </p>
            </div>
          </div>
        </section>

        {/* Name Your Price Terms */}
        <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal" id="name-your-price-terms">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">Terms of Submission for &ldquo;Name Your Price&rdquo; Requests</h2>
          <p className="text-sm text-[#CBD5E1] font-number tracking-widest uppercase mb-8">Last Updated: June 26, 2026</p>

          <div className="space-y-6 text-[#e2e8f0] leading-relaxed">
            <p>
              By clicking &ldquo;Submit,&rdquo; &ldquo;Send Bid,&rdquo; or otherwise submitting the
              Name Your Price form, you (the &ldquo;Customer&rdquo;) expressly agree to the following
              terms and conditions set forth by Nailed It Property Solutions (the &ldquo;Company&rdquo;).
              Please read these terms carefully before submitting your request.
            </p>

            <div>
              <h3 className="text-xl font-heading font-bold uppercase tracking-wide text-brand-gold mt-8 mb-2">1. Nature of the Submission</h3>
              <p className="mb-2">
                <strong className="text-white">1.1 Not a Binding Contract:</strong> The submission of this form, including any
                proposed price, job description, or uploaded media, does not constitute a binding legal
                agreement, a guaranteed contract, or a finalized bid for services.
              </p>
              <p>
                <strong className="text-white">1.2 Initiation of Negotiation:</strong> This form serves strictly as an invitation
                to negotiate. It is a preliminary request designed to begin a discussion regarding potential
                home repair or maintenance services.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-heading font-bold uppercase tracking-wide text-brand-gold mt-8 mb-2">2. Review and Response Process</h3>
              <p className="mb-2">
                <strong className="text-white">2.1 Right to Reject:</strong> Nailed It Property Solutions reserves the absolute
                right to reject any submitted price, project, or request at its sole discretion, without
                providing a reason or justification.
              </p>
              <p className="mb-2">
                <strong className="text-white">2.2 Counter-Offers:</strong> The Company may, at its discretion, respond to your
                submission with a counter-offer. A counter-offer is a new proposal and does not bind either
                party until explicitly accepted in writing by both the Customer and the Company.
              </p>
              <p>
                <strong className="text-white">2.3 No Guarantee of Service:</strong> Submitting a request does not guarantee that
                the Company has the scheduling availability, resources, or intent to complete the requested work.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-heading font-bold uppercase tracking-wide text-brand-gold mt-8 mb-2">3. Accuracy of Information and Scope of Work</h3>
              <p className="mb-2">
                <strong className="text-white">3.1 Customer Responsibility:</strong> The Customer agrees to provide accurate,
                truthful, and complete information regarding the scope of work, property conditions, and
                any potential hazards.
              </p>
              <p className="mb-2">
                <strong className="text-white">3.2 On-Site Verification:</strong> Any accepted bid, counter-offer, or preliminary
                agreement is entirely contingent upon an on-site physical inspection by a representative of
                Nailed It Property Solutions.
              </p>
              <p>
                <strong className="text-white">3.3 Price Adjustments:</strong> If the actual scope of work, material requirements,
                or property conditions differ materially from the Customer&rsquo;s submitted description or
                uploaded media, the Company reserves the right to immediately withdraw any accepted bid or
                counter-offer and issue a revised estimate.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-heading font-bold uppercase tracking-wide text-brand-gold mt-8 mb-2">4. Subscription Tier Pricing (If Applicable)</h3>
              <p>
                If the Customer is an active subscriber to a Nailed It Property Solutions maintenance plan,
                any priority routing or exclusive discounts applied to the &ldquo;Name Your Price&rdquo; tool
                are contingent upon the Customer&rsquo;s account being in good standing at the time of both
                the submission and the completion of the work.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-heading font-bold uppercase tracking-wide text-brand-gold mt-8 mb-2">5. Limitation of Liability</h3>
              <p>
                To the maximum extent permitted by law, Nailed It Property Solutions shall not be held liable
                for any direct, indirect, incidental, or consequential damages arising from the use of this
                submission form, the rejection of a proposed bid, delays in communication, or the inability
                to reach a final agreement for services.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-heading font-bold uppercase tracking-wide text-brand-gold mt-8 mb-2">6. Governing Law</h3>
              <p>
                These terms shall be governed by and construed in accordance with the laws of the State of
                Georgia. Any disputes arising from this preliminary submission process shall be subject to
                the exclusive jurisdiction of the courts located in Georgia.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-heading font-bold uppercase tracking-wide text-brand-gold mt-8 mb-2">7. Acknowledgment</h3>
              <p>
                By submitting this form, you acknowledge that you have read, understood, and agree to be
                bound by these Terms of Submission. You further acknowledge that no work will commence, and
                no final agreement is formed, until a formal, separate written contract or final quote is
                approved by both parties.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default Terms;
