import { useState, useRef } from 'react';
import { Check, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import useScrollReveal from '../hooks/useScrollReveal';
import usePageMeta from '../hooks/usePageMeta';
import { supabase } from '../lib/supabase';

const STEPS = ['Contact', 'Skills', 'Logistics', 'Review'];

const OPEN_ROLES = [
  {
    title: 'Field Technician',
    desc: 'Perform scheduled maintenance visits, minor-to-moderate repairs, and respond to 24/7 emergencies.',
    pay: 'Est: $50,000 - $68,000 / year',
  },
  {
    title: 'Office Coordinator',
    desc: 'Manage scheduling, customer communication, dispatch coordination, and administrative support.',
    pay: 'Est: $38,000 - $50,000 / year',
  },
  {
    title: 'Maintenance Specialist',
    desc: 'Focus on recurring subscription visits, routine inspections, tune-ups, and early problem detection.',
    pay: 'Est: $46,000 - $62,000 / year',
  },
  {
    title: 'Account Manager',
    desc: 'Client-facing relationship lead for homeowners, landlords, and investors enrolled in ongoing service plans.',
    pay: 'Est: $48,000 - $70,000 / year',
  },
  {
    title: 'Compliance Specialist',
    desc: 'Ensure every job is logged accurately, creating verified property upkeep histories.',
    pay: 'Est: $42,000 - $58,000 / year',
  },
  {
    title: 'Emergency Technician',
    desc: 'Handle urgent after-hours service calls, stabilizing issues quickly to reduce property damage.',
    pay: 'Est: $52,000 - $72,000 / year',
  },
];

const POSITION_OPTIONS = [
  ...OPEN_ROLES.map((r) => r.title),
  'General Maintenance',
  'Painter',
  'Drywall Specialist',
  'Unit Turnover Tech',
  'Plumbing',
  'Other',
];

function Careers() {
  useScrollReveal();
  usePageMeta(
    'Careers | Join the Nailed It Property Solutions Team | Rome, GA',
    'Looking for a hands-on career in property maintenance? Join Nailed It Property Solutions in Rome, GA. Apply today for handyman, painter, and technician positions.'
  );

  const formSectionRef = useRef(null);
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    contactMethod: '',
    city: '',
    zip: '',
    workAuth: '',
    over18: '',
    hasLicense: '',
    employmentType: '',
    position: '',
    experience: '',
    skills: [],
    hasTools: '',
    certifications: '',
    startDate: '',
    availability: [],
    lastJob: '',
    references: '',
    acknowledge: false,
    signature: '',
    signDate: '',
  });

  const handleSelectRole = (roleTitle) => {
    setFormData((prev) => ({ ...prev, position: roleTitle }));
    setStep(0);
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    if (type === 'checkbox' && name === 'skills') {
      setFormData((prev) => ({
        ...prev,
        skills: checked
          ? [...prev.skills, value]
          : prev.skills.filter((s) => s !== value),
      }));
    } else if (type === 'checkbox' && name === 'availability') {
      setFormData((prev) => ({
        ...prev,
        availability: checked
          ? [...prev.availability, value]
          : prev.availability.filter((a) => a !== value),
      }));
    } else if (type === 'checkbox' && name === 'acknowledge') {
      setFormData((prev) => ({ ...prev, acknowledge: checked }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const nextStep = () => setStep((s) => Math.min(s + 1, STEPS.length - 1));
  const prevStep = () => setStep((s) => Math.max(s - 1, 0));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    const submission = new FormData();
    Object.entries(formData).forEach(([key, val]) => {
      submission.append(key, Array.isArray(val) ? val.join(', ') : val);
    });

    try {
      const [{ error: dbErr }, formRes] = await Promise.all([
        supabase.from('career_applications').insert({
          data: formData,
          status: 'new',
        }),
        fetch('https://formspree.io/f/xrewzpvl', {
          method: 'POST',
          body: submission,
          headers: { Accept: 'application/json' },
        }).catch(() => null),
      ]);

      if (dbErr) {
        console.error('Career application DB save error:', dbErr);
      }

      if (!dbErr || formRes?.ok) {
        toast.success('Application submitted! We will be in touch if there is a fit.');
        setStep(0);
        setFormData({
          firstName: '', lastName: '', email: '', phone: '',
          contactMethod: '', city: '', zip: '', workAuth: '', over18: '',
          hasLicense: '', employmentType: '', position: '', experience: '',
          skills: [], hasTools: '', certifications: '', startDate: '',
          availability: [], lastJob: '', references: '', acknowledge: false,
          signature: '', signDate: '',
        });
      } else {
        toast.error(dbErr?.message || 'Something went wrong submitting your application. Please try again or call (706) 237-8184.');
      }
    } catch (err) {
      toast.error(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClasses = 'w-full bg-[#0A0A0A] border border-white/15 rounded-md p-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors mb-4 [color-scheme:dark]';
  const labelClasses = 'block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2 mt-4';
  const btnClasses = 'gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-6 py-2.5 rounded transition-opacity shadow-lg disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  const btnBackClasses = 'bg-transparent border border-brand-gold text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-6 py-2.5 rounded transition-colors cursor-pointer';

  return (
    <div className="max-w-6xl mx-auto px-4 py-16 page-fade-in">
      <section className="text-center mb-16 reveal">
        <h1 className="text-4xl md:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6">Join Our Team</h1>
        <div className="max-w-3xl mx-auto text-lg text-[#CBD5E1] space-y-4">
          <p>
            Nailed It Property Solutions is growing &mdash; and we&rsquo;re looking for
            skilled, reliable people who take pride in honest work. If you believe
            in doing things right the first time and want to be part of a team
            that&rsquo;s raising the standard for property care in Rome, GA, we want
            to hear from you.
          </p>
          <p>
            We offer competitive pay, a respectful work environment, and the
            opportunity to build something meaningful in your community.
          </p>
        </div>
      </section>

      <section className="mb-20 reveal">
        <h2 className="text-3xl font-heading font-bold text-center uppercase tracking-widest text-white mb-3">Open Roles in the Next 180 Days</h2>
        <p className="text-center text-sm text-[#CBD5E1] max-w-2xl mx-auto mb-8">
          We are actively reviewing qualified field technicians and accepting <strong className="text-brand-gold">talent-pool applications</strong> for all 6 expansion roles below. Select any card to pre-fill the application.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {OPEN_ROLES.map((role) => {
            const isSelected = formData.position === role.title;
            return (
              <button
                key={role.title}
                type="button"
                onClick={() => handleSelectRole(role.title)}
                className={`text-left bg-[#111111] p-6 rounded-xl border transition-all hover:-translate-y-1 shadow-xl flex flex-col justify-between cursor-pointer group ${
                  isSelected ? 'border-brand-gold ring-1 ring-brand-gold/40' : 'border-white/10 hover:border-brand-gold/60'
                }`}
              >
                <div>
                  <h3 className="text-xl font-bold text-brand-gold uppercase tracking-wider mb-2 group-hover:text-white transition-colors">
                    {role.title}
                  </h3>
                  <p className="text-[#CBD5E1] text-sm mb-4 leading-relaxed">{role.desc}</p>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-white/10 w-full">
                  <span className="text-xs text-white font-number">{role.pay}</span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-brand-gold">
                    <span>Apply</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mb-20 reveal">
        <h2 className="text-3xl font-heading font-bold text-center uppercase tracking-widest text-white mb-8">What We Look For</h2>
        <div className="w-24 h-1 bg-brand-gold mx-auto mb-12"></div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          {[
            { title: 'Integrity', desc: 'You do the right thing even when no one is watching. You treat clients\' homes like your own.' },
            { title: 'Reliability', desc: 'You show up on time, communicate clearly, and follow through on commitments.' },
            { title: 'Skill & Willingness', desc: 'Whether you\'re experienced or eager to grow, we value people who take the craft seriously.' },
            { title: 'Local Pride', desc: 'You care about the Rome community and want to see properties — and people — thrive.' },
          ].map((val, i) => (
            <div key={i} className="bg-[#111111] p-8 rounded-xl text-center border border-white/10 shadow-xl">
              <h3 className="text-xl font-heading font-bold uppercase text-brand-gold mb-4">{val.title}</h3>
              <p className="text-[#CBD5E1] text-sm leading-relaxed">{val.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section ref={formSectionRef} id="apply-form" className="reveal max-w-3xl mx-auto scroll-mt-28">
        <h2 className="text-3xl font-heading font-bold text-center uppercase tracking-widest text-white mb-8">Apply Now</h2>
        <div className="w-24 h-1 bg-brand-gold mx-auto mb-12"></div>

        <div className="flex justify-between items-center mb-12 px-4">
          {STEPS.map((label, i) => (
            <div key={label} className={`flex flex-col items-center flex-1 ${i === step ? 'text-brand-gold' : i < step ? 'text-white' : 'text-[#64748B]'}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center mb-2 font-bold font-number ${i === step ? 'bg-brand-gold text-[#0A0A0A]' : i < step ? 'bg-[#222222] text-white border border-brand-gold/50' : 'bg-[#111111] text-[#64748B] border border-white/10'}`}>
                {i < step ? <Check className="w-4 h-4" /> : i + 1}
              </div>
              <span className="text-xs font-heading uppercase tracking-wider hidden sm:block">{label}</span>
            </div>
          ))}
        </div>

        <form className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-2xl" onSubmit={handleSubmit}>
          {step === 0 && (
            <>
              <div>
                <label className={labelClasses} htmlFor="position-step1">Position / Role</label>
                <select className={inputClasses} id="position-step1" name="position" value={formData.position} onChange={handleChange} required>
                  <option value="">Select a position</option>
                  {POSITION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClasses} htmlFor="firstName">First Name</label>
                  <input className={inputClasses} type="text" id="firstName" name="firstName" value={formData.firstName} onChange={handleChange} placeholder="First name" required />
                </div>
                <div>
                  <label className={labelClasses} htmlFor="lastName">Last Name</label>
                  <input className={inputClasses} type="text" id="lastName" name="lastName" value={formData.lastName} onChange={handleChange} placeholder="Last name" required />
                </div>
              </div>
              <div>
                <label className={labelClasses} htmlFor="email">Email Address</label>
                <input className={inputClasses} type="email" id="email" name="email" value={formData.email} onChange={handleChange} placeholder="you@example.com" required />
              </div>
              <div>
                <label className={labelClasses} htmlFor="phone">Phone Number</label>
                <input className={inputClasses} type="tel" id="phone" name="phone" value={formData.phone} onChange={handleChange} placeholder="(706) 555-0199" required />
              </div>
              <div>
                <label className={labelClasses}>Preferred Contact Method</label>
                <div className="flex gap-6 mb-4">
                  {['Email', 'Text', 'Phone'].map(method => (
                    <label key={method} className="flex items-center gap-2 cursor-pointer text-white">
                      <input type="radio" name="contactMethod" value={method} checked={formData.contactMethod === method} onChange={handleChange} className="accent-[#C5A059] w-4 h-4" /> {method}
                    </label>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClasses} htmlFor="city">City</label>
                  <input className={inputClasses} type="text" id="city" name="city" value={formData.city} onChange={handleChange} placeholder="Rome" required />
                </div>
                <div>
                  <label className={labelClasses} htmlFor="zip">Zip Code</label>
                  <input className={inputClasses} type="text" id="zip" name="zip" value={formData.zip} onChange={handleChange} placeholder="30165" required />
                </div>
              </div>
              <div className="bg-[#0A0A0A] border border-white/10 rounded-md p-4 mt-2 mb-4">
                <label className="flex items-center gap-3 cursor-pointer text-white text-sm">
                  <input
                    type="checkbox"
                    checked={formData.over18 === 'Yes'}
                    onChange={(e) => setFormData((prev) => ({ ...prev, over18: e.target.checked ? 'Yes' : '' }))}
                    required
                    className="accent-[#C5A059] w-4 h-4 rounded shrink-0"
                  />
                  <span>I confirm I am 18 years of age or older.</span>
                </label>
              </div>
              <div className="flex justify-end mt-6">
                <button type="button" className={btnClasses} onClick={nextStep}>Next: Skills &rarr;</button>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div>
                <label className={labelClasses} htmlFor="position">Position Applied For</label>
                <select className={inputClasses} id="position" name="position" value={formData.position} onChange={handleChange} required>
                  <option value="">Select a position</option>
                  {POSITION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClasses} htmlFor="experience">Years of Experience</label>
                <select className={inputClasses} id="experience" name="experience" value={formData.experience} onChange={handleChange} required>
                  <option value="">Select</option>
                  <option value="0-1">0 – 1 years</option>
                  <option value="2-4">2 – 4 years</option>
                  <option value="5+">5+ years</option>
                </select>
              </div>
              <div>
                <label className={labelClasses}>Trade Skills (check all that apply)</label>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  {['Plumbing basics', 'Electrical basics', 'HVAC', 'Drywall repair', 'Painting', 'Carpentry', 'Roofing'].map((skill) => (
                    <label key={skill} className="flex items-center gap-2 cursor-pointer text-[#CBD5E1] hover:text-white transition-colors">
                      <input type="checkbox" name="skills" value={skill} checked={formData.skills.includes(skill)} onChange={handleChange} className="accent-[#C5A059] w-4 h-4 rounded" />
                      {skill}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClasses}>Do you have your own tools?</label>
                <div className="flex gap-6 mb-4">
                  {['Yes', 'No', 'Some'].map(opt => (
                    <label key={opt} className="flex items-center gap-2 cursor-pointer text-white">
                      <input type="radio" name="hasTools" value={opt} checked={formData.hasTools === opt} onChange={handleChange} className="accent-[#C5A059] w-4 h-4" /> {opt}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClasses} htmlFor="certifications">Certifications or Licenses</label>
                <textarea className={`${inputClasses} min-h-[80px]`} id="certifications" name="certifications" value={formData.certifications} onChange={handleChange} placeholder="EPA certification, trade licenses, etc."></textarea>
              </div>
              <div className="flex justify-between mt-8">
                <button type="button" className={btnBackClasses} onClick={prevStep}>&larr; Back</button>
                <button type="button" className={btnClasses} onClick={nextStep}>Next: Logistics &rarr;</button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <label className={labelClasses}>Authorized to work in the US?</label>
                <div className="flex gap-6 mb-4">
                  {['Yes', 'No'].map(opt => (
                    <label key={opt} className="flex items-center gap-2 cursor-pointer text-white">
                      <input type="radio" name="workAuth" value={opt} checked={formData.workAuth === opt} onChange={handleChange} required className="accent-[#C5A059] w-4 h-4" /> {opt}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClasses}>Are you 18 years of age or older?</label>
                <div className="flex gap-6 mb-4">
                  {['Yes', 'No'].map(opt => (
                    <label key={opt} className="flex items-center gap-2 cursor-pointer text-white">
                      <input type="radio" name="over18" value={opt} checked={formData.over18 === opt} onChange={handleChange} required className="accent-[#C5A059] w-4 h-4" /> {opt}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClasses}>Valid driver&rsquo;s license &amp; reliable transportation?</label>
                <div className="flex gap-6 mb-4">
                  {['Yes', 'No'].map(opt => (
                    <label key={opt} className="flex items-center gap-2 cursor-pointer text-white">
                      <input type="radio" name="hasLicense" value={opt} checked={formData.hasLicense === opt} onChange={handleChange} required className="accent-[#C5A059] w-4 h-4" /> {opt}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClasses} htmlFor="employmentType">Employment Type</label>
                <select className={inputClasses} id="employmentType" name="employmentType" value={formData.employmentType} onChange={handleChange} required>
                  <option value="">Select</option>
                  <option value="W-2 Employee">W-2 Employee</option>
                  <option value="1099 Independent Contractor">1099 Independent Contractor</option>
                </select>
              </div>
              <div>
                <label className={labelClasses} htmlFor="startDate">Available to Start</label>
                <input className={inputClasses} type="date" id="startDate" name="startDate" value={formData.startDate} onChange={handleChange} />
              </div>
              <div>
                <label className={labelClasses}>Schedule Availability</label>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  {['Full-time', 'Part-time', 'Weekends', 'Emergency On-Call'].map((avail) => (
                    <label key={avail} className="flex items-center gap-2 cursor-pointer text-[#CBD5E1] hover:text-white transition-colors">
                      <input type="checkbox" name="availability" value={avail} checked={formData.availability.includes(avail)} onChange={handleChange} className="accent-[#C5A059] w-4 h-4 rounded" />
                      {avail}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClasses} htmlFor="lastJob">Most Recent Job &amp; Reason for Leaving</label>
                <textarea className={`${inputClasses} min-h-[80px]`} id="lastJob" name="lastJob" value={formData.lastJob} onChange={handleChange}></textarea>
              </div>
              <div>
                <label className={labelClasses} htmlFor="references">References (name &amp; phone for two professional references)</label>
                <textarea className={`${inputClasses} min-h-[80px]`} id="references" name="references" value={formData.references} onChange={handleChange}></textarea>
              </div>
              <div className="flex justify-between mt-8">
                <button type="button" className={btnBackClasses} onClick={prevStep}>&larr; Back</button>
                <button type="button" className={btnClasses} onClick={nextStep}>Next: Review &rarr;</button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="bg-[#0A0A0A]/50 p-6 rounded-lg mb-8 border border-white/10">
                <label className="flex items-start gap-4 cursor-pointer">
                  <input type="checkbox" name="acknowledge" checked={formData.acknowledge} onChange={handleChange} required className="accent-[#C5A059] w-5 h-5 mt-1" />
                  <span className="text-sm text-[#CBD5E1] leading-relaxed">I certify that the information provided is true and complete to the best of my knowledge. I understand that any false statements may disqualify me from employment or result in termination.</span>
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClasses} htmlFor="signature">Digital Signature (type full name)</label>
                  <input className={inputClasses} type="text" id="signature" name="signature" value={formData.signature} onChange={handleChange} required />
                </div>
                <div>
                  <label className={labelClasses} htmlFor="signDate">Date</label>
                  <input className={inputClasses} type="date" id="signDate" name="signDate" value={formData.signDate} onChange={handleChange} required />
                </div>
              </div>
              <p className="text-xs text-[#CBD5E1] italic text-center mt-4">
                SSN, government ID, and resume will be collected securely after initial review.
              </p>
              <div className="flex justify-between mt-8">
                <button type="button" className={btnBackClasses} onClick={prevStep}>&larr; Back</button>
                <button type="submit" className={btnClasses} disabled={!formData.acknowledge || submitting}>
                  {submitting ? 'Submitting...' : 'Submit Application'}
                </button>
              </div>
            </>
          )}
        </form>
      </section>
    </div>
  );
}

export default Careers;
