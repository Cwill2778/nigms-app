import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Phone, Mail, Clock, ShieldAlert, Siren } from 'lucide-react';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import { SITE_CONFIG } from '../config/site';
import { supabase } from '../lib/supabase';
import portrait from '../assets/charlesImg.jpg';
import storeFront from '../assets/storeFront.webp';

const contactSchema = z.object({
  name: z.string().min(2, 'Please provide your full name'),
  address: z.string().min(5, 'We need the address to know where to go'),
  email: z.string().email('Please provide a valid email'),
  phone: z.string().min(10, 'We need a valid phone number to reach you'),
  interest: z.string().min(1, 'Please select how we can help'),
  message: z.string().min(10, 'Please provide a few more details so we know what to bring'),
});

function Contact() {
  useScrollToTop();
  usePageMeta(
    'Contact Nailed It Property Solutions | Book a Service',
    'Reach out to Nailed It Property Solutions for estimates, emergency repairs, or maintenance subscriptions in Rome, GA.'
  );

  const [searchParams] = useSearchParams();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { register, handleSubmit, reset, setValue, formState: { errors } } = useForm({
    resolver: zodResolver(contactSchema),
  });

  useEffect(() => {
    const plan = searchParams.get('plan');
    const interest = searchParams.get('interest');
    if (interest === 'landlord') {
      setValue('interest', "I'm a landlord looking for Portfolio Management");
    } else if (interest === 'diagnostic') {
      setValue('interest', 'I need a quote for a repair or project');
      setValue('message', 'I would like to schedule a $100 onsite diagnostic evaluation by Charles (100% credited toward completed work).');
    }
    if (plan) {
      if (interest !== 'landlord' && interest !== 'diagnostic') {
        setValue('interest', 'I want to sign up for a Maintenance Subscription');
      }
      setValue('message', `I am interested in enrolling in ${plan}. Please contact me with next steps.`);
    }
  }, [searchParams, setValue]);

  const onSubmit = async (data) => {
    setIsSubmitting(true);
    try {
      const dbData = { ...data };
      if (dbData.address) {
        dbData.message = 'Address: ' + dbData.address + '\n\n' + dbData.message;
        delete dbData.address;
      }
      const { error } = await supabase.from('contact_submissions').insert(dbData);
      if (error) throw error;
      if (window.rkp) window.rkp('event', 'CONTACT');

      const res = await fetch('https://formspree.io/f/xqeooyyl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data),
      });

      if (res.ok) {
        toast.success('Request Received!', { description: "We've got your info and will be in touch shortly." });
        reset();
      } else {
        throw new Error('Formspree returned an error');
      }
    } catch {
      toast.error('Something went wrong.', { description: 'Please try again or call us directly.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen pb-24">
      {/* Full-bleed Hero */}
      <section
        className="relative w-full px-4 py-24 md:py-32 text-center bg-cover bg-center bg-no-repeat mb-16 border-b-2 border-brand-gold shadow-[0_4px_20px_rgba(197,160,89,0.2)]"
        style={{ backgroundImage: `url(${storeFront})` }}
      >
        <div className="absolute inset-0 bg-[#0A0A0A]/80"></div>
        <div className="relative z-10 max-w-4xl mx-auto">
          <h1 className="text-4xl md:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6 drop-shadow-lg">
            Let&apos;s Get To Work.
          </h1>
          <div className="h-1 w-24 bg-brand-gold mx-auto mb-8"></div>
          <p className="text-xl text-[#CBD5E1] leading-relaxed max-w-2xl mx-auto drop-shadow-md">
            Stop dealing with property stress. Drop us a line below, and we&apos;ll get back to you with real solutions and honest pricing.
          </p>
        </div>
      </section>

      {/* 24/7 Emergency Call Banner */}
      <section className="max-w-6xl mx-auto px-4 mb-12">
        <div className="bg-red-950/45 border-2 border-brand-gold rounded-xl p-5 sm:p-6 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xl">
          <div className="flex items-start sm:items-center gap-4 text-left">
            <div className="w-12 h-12 rounded-full bg-brand-gold text-[#0A0A0A] flex items-center justify-center shrink-0">
              <Siren className="w-6 h-6" />
            </div>
            <div>
              <p className="text-brand-gold font-body text-xs font-bold uppercase tracking-widest">24/7 Emergency Dispatch</p>
              <h2 className="text-white font-heading font-bold text-lg sm:text-xl uppercase tracking-wide">
                Urgent leak, broken lock, or hazard? Call <span className="font-number text-brand-gold">{SITE_CONFIG.phoneDisplay}</span> now
              </h2>
              <p className="text-xs text-[#e2e8f0] mt-0.5">
                Direct emergency callback within <span className="font-number font-bold">15 minutes</span> &mdash; please call instead of using the contact form for active emergencies.
              </p>
            </div>
          </div>
          <a
            href={SITE_CONFIG.phoneHref}
            className="gold-gradient text-[#0A0A0A] font-number font-bold uppercase tracking-wider text-sm px-6 py-3.5 rounded-md shadow-lg hover:opacity-90 transition-opacity shrink-0 w-full md:w-auto text-center inline-flex items-center justify-center gap-2"
          >
            <Phone className="w-4 h-4" />
            <span>Call {SITE_CONFIG.phoneDisplay}</span>
          </a>
        </div>
      </section>

      {/* Main Bio Grid */}
      <section className="max-w-6xl mx-auto px-4 mb-20">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center bg-[#111111] border border-white/10 p-8 md:p-12 rounded-xl shadow-2xl">
          <div className="order-2 lg:order-1 flex flex-col">
            <div className="overflow-hidden rounded-xl border border-white/15 shadow-2xl">
              <img
                src={portrait}
                alt="Charles Willis, Owner & Field Operations"
                className="w-full h-auto object-cover block"
              />
            </div>
            <div className="mt-4 bg-[#0A0A0A] border border-brand-gold/60 px-5 py-3.5 rounded-lg flex items-center justify-between shadow-lg">
              <div>
                <p className="text-white font-heading font-bold uppercase tracking-wider text-base">Charles Willis</p>
                <p className="text-brand-gold text-xs font-bold uppercase tracking-widest">Owner &amp; Field Operations</p>
              </div>
              <span className="text-xs text-[#CBD5E1] font-body uppercase tracking-wider hidden sm:inline">Rome, GA</span>
            </div>
          </div>

          <div className="order-1 lg:order-2">
            <h2 className="text-3xl md:text-4xl text-white font-heading font-bold uppercase tracking-wider mb-6">
              Built on Trust. <span className="block text-brand-gold mt-2">Driven by Craftsmanship.</span>
            </h2>
            <div className="h-1 w-16 bg-brand-gold mb-8"></div>
            <p className="text-lg text-[#CBD5E1] leading-relaxed mb-6">
              Charles Willis is a skilled tradesman and Rome, GA native who built Nailed It Property Solutions to fix an industry plagued by unreliability.
            </p>
            <p className="text-md text-[#e2e8f0] leading-relaxed mb-6 border-l-4 border-brand-gold pl-6 italic">
              &ldquo;I started this company because I saw too many homeowners getting ghosted by contractors, overcharged for simple fixes, or left with sub-par work. I wanted to bring professionalism and transparency back to the trades.&rdquo;
            </p>
            <p className="text-md text-[#CBD5E1] leading-relaxed">
              With a diverse background in heavy equipment operation, fine carpentry, and comprehensive property management, Charles possesses the unique ability to diagnose complex structural issues while maintaining an eye for finish details.
            </p>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4">
        <div className="flex flex-col md:flex-row gap-12">
          {/* Contact Info Sidebar */}
          <div className="w-full md:w-1/3 bg-[#111111]/90 border border-white/10 p-8 rounded-xl shadow-lg h-fit">
            <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider mb-6 border-b border-white/10 pb-4">Reach Out Directly</h2>

            <div className="mb-6">
              <h3 className="text-[#CBD5E1] text-xs uppercase tracking-wider mb-1 font-bold">Service Area</h3>
              <p className="text-white font-semibold text-sm">Proudly serving Rome, Floyd County &amp; surrounding areas.</p>
            </div>

            <div className="mb-6">
              <h3 className="text-[#CBD5E1] text-xs uppercase tracking-wider mb-1 font-bold">Call or Text</h3>
              <a href="tel:+17062378184" className="inline-flex items-center gap-2 text-brand-gold text-xl font-number font-bold hover:text-white transition-colors">
                <Phone className="w-5 h-5 shrink-0" />
                <span>(706) 237-8184</span>
              </a>
            </div>

            <div className="mb-6">
              <h3 className="text-[#CBD5E1] text-xs uppercase tracking-wider mb-1 font-bold">Email Us</h3>
              <a href="mailto:info@naileditpropertysolutions.com" className="inline-flex items-center gap-2 text-brand-gold hover:text-white transition-colors break-all text-sm">
                <Mail className="w-4 h-4 shrink-0" />
                <span>info@naileditpropertysolutions.com</span>
              </a>
            </div>

            <div className="mb-2 space-y-2">
              <h3 className="text-[#CBD5E1] text-xs uppercase tracking-wider mb-1 font-bold">Availability</h3>
              <p className="text-white font-bold flex items-center gap-2 text-sm">
                <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>24/7 Emergency Response</span>
              </p>
              <p className="text-xs text-[#CBD5E1] italic">Because emergencies don&apos;t stick to business hours.</p>
              <div className="pt-2 border-t border-white/10 text-sm text-white space-y-1 font-number">
                <p className="font-bold flex items-center gap-2 text-brand-gold text-xs uppercase tracking-wider">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>Standard Business Hours</span>
                </p>
                <p>Mon–Fri 7:00 a.m.–7:00 p.m.</p>
                <p>Sat–Sun 12:00 p.m.–5:00 p.m.</p>
              </div>
            </div>
          </div>

          {/* Contact Form */}
          <div className="w-full md:w-2/3 bg-[#111111] p-8 md:p-12 rounded-xl shadow-2xl border border-white/10">
            <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider mb-8">Tell Us What You Need</h2>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label htmlFor="name" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">Full Name</label>
                  <input
                    type="text"
                    id="name"
                    {...register('name')}
                    placeholder="Your full name"
                    className={`w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors ${errors.name ? 'border-red-500' : ''}`}
                  />
                  {errors.name && <p className="text-red-400 text-xs mt-1">{errors.name.message}</p>}
                </div>
                <div>
                  <label htmlFor="phone" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">Best Contact Number</label>
                  <input
                    type="tel"
                    id="phone"
                    {...register('phone')}
                    placeholder="(706) 555-0199"
                    className={`w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors ${errors.phone ? 'border-red-500' : ''}`}
                  />
                  {errors.phone && <p className="text-red-400 text-xs mt-1">{errors.phone.message}</p>}
                </div>
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">Email Address</label>
                <input
                  type="email"
                  id="email"
                  {...register('email')}
                  placeholder="you@example.com"
                  className={`w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors ${errors.email ? 'border-red-500' : ''}`}
                />
                {errors.email && <p className="text-red-400 text-xs mt-1">{errors.email.message}</p>}
              </div>

              <div>
                <label htmlFor="address" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">Service Address</label>
                <input
                  type="text"
                  id="address"
                  {...register('address')}
                  placeholder="123 Broad St, Rome, GA 30161"
                  className={`w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors ${errors.address ? 'border-red-500' : ''}`}
                />
                {errors.address && <p className="text-red-400 text-xs mt-1">{errors.address.message}</p>}
              </div>

              <div>
                <label htmlFor="interest" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">How Can We Help?</label>
                <select
                  id="interest"
                  {...register('interest')}
                  className={`w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white focus:outline-none focus:border-brand-gold transition-colors ${errors.interest ? 'border-red-500' : ''}`}
                >
                  <option value="">Select an option...</option>
                  <option value="I need a quote for a repair or project">I need a quote for a repair or project (Free Photo Estimate)</option>
                  <option value="I want to sign up for a Maintenance Subscription">I want to sign up for a Maintenance Subscription</option>
                  <option value="I'm a landlord looking for Portfolio Management">I&apos;m a landlord looking for Portfolio Management</option>
                  <option value="I just have a general question">I just have a general question</option>
                </select>
                {errors.interest && <p className="text-red-400 text-xs mt-1">{errors.interest.message}</p>}
              </div>

              <div>
                <label htmlFor="message" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">Give Us The Details:</label>
                <textarea
                  id="message"
                  rows="5"
                  placeholder="Tell us a little bit about what's going on..."
                  {...register('message')}
                  className={`w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors ${errors.message ? 'border-red-500' : ''}`}
                ></textarea>
                {errors.message && <p className="text-red-400 text-xs mt-1">{errors.message.message}</p>}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-8 py-4 rounded-md transition-all text-lg shadow-lg disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSubmitting ? 'Sending...' : 'Request Free Photo Estimate'}
              </button>
              <p className="text-xs text-[#CBD5E1] text-center font-number">
                {SITE_CONFIG.diagnosticPolicy}
              </p>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}

export default Contact;
