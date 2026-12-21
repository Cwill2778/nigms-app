import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import {
  Phone,
  Mail,
  MapPin,
  Clock,
  ShieldAlert,
  Siren,
  Upload,
  CheckCircle2,
  ShieldCheck,
  Award,
  SlidersHorizontal,
  X,
  Lock,
} from 'lucide-react';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import { SITE_CONFIG } from '../config/site';
import { supabase } from '../lib/supabase';
import { processPickedAttachments, resolveUploadContentType } from '../utils/photoAttachments';
import { sanitizeAndWatermarkImage } from '../utils/imageSanitizer';
import { PROJECTS } from '../components/BeforeAfterGallery';
import storeFront from '../assets/storeFront.webp';

const URGENCY_OPTIONS = [
  'Emergency / Today',
  'Within 24–48 Hours',
  'This Week / Flexible',
];

const CONTACT_METHOD_OPTIONS = ['SMS', 'Call', 'Email', 'No Preference'];

const contactSchema = z
  .object({
    name: z.string().min(2, 'Please provide your name'),
    phone: z.string().min(10, 'Please provide a valid phone number'),
    email: z.string().email('Please provide a valid email address').optional().or(z.literal('')),
    company_website: z.string().optional(),
    propertyAddress: z.string().optional(),
    urgency: z.enum(['Emergency / Today', 'Within 24–48 Hours', 'This Week / Flexible']),
    contactPreference: z.enum(['SMS', 'Call', 'Email', 'No Preference']),
    message: z.string().min(10, 'Please describe what you need help with'),
    termsAccepted: z.boolean().refine((val) => val === true, {
      message: 'Please agree to the Terms of Service and Privacy Policy to continue.',
    }),
    smsConsent: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.contactPreference === 'SMS' && !data.smsConsent) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['smsConsent'],
        message: 'Please check the SMS consent box below when selecting SMS.',
      });
    }
    if (data.contactPreference === 'Email' && !data.email?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['email'],
        message: 'Please enter your email address when selecting Email as your preferred contact method.',
      });
    }
  });

function Contact() {
  useScrollToTop();
  usePageMeta(
    'Contact Nailed It Property Solutions | Book a Service',
    'Reach out to Nailed It Property Solutions for free photo estimates, $100 credited onsite diagnostics, or maintenance subscriptions in Rome, GA.'
  );

  const [searchParams] = useSearchParams();
  const { hash } = useLocation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [files, setFiles] = useState([]);
  const [dismissedProjectId, setDismissedProjectId] = useState(null);
  const fileInputRef = useRef(null);

  const projectParam = searchParams.get('project');
  const selectedProject =
    projectParam && projectParam !== dismissedProjectId
      ? PROJECTS.find((p) => p.id === projectParam || p.trackingId === projectParam) || null
      : null;

  const { register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      email: '',
      company_website: '',
      propertyAddress: '',
      urgency: 'Within 24–48 Hours',
      contactPreference: 'No Preference',
      termsAccepted: false,
      smsConsent: false,
    },
  });

  const selectedPreference = watch('contactPreference');
  const selectedUrgency = watch('urgency');

  useEffect(() => {
    if (hash === '#estimate-form') {
      setTimeout(() => {
        document.getElementById('estimate-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }
  }, [hash]);

  useEffect(() => {
    const plan = searchParams.get('plan');
    const interest = searchParams.get('interest');
    const deal = searchParams.get('deal');
    if (interest === 'landlord') {
      setValue('message', "I'm a landlord interested in Portfolio Management. Please reach out with details.");
    } else if (interest === 'diagnostic') {
      setValue('message', 'I would like to schedule a $100 onsite diagnostic evaluation by Charles (100% credited toward completed work).');
    }
    if (deal === 'honey-do-149') {
      setValue('message', 'I would like to book the 2-Hour "Honey-Do Knockout" — $149 Flat deal.');
    } else if (deal === 'rescue-50') {
      setValue('message', 'I would like to claim the $50 "Ghosted Contractor" Rescue Credit on my repair.');
    } else if (deal === 'split-trip-25') {
      setValue('message', 'I would like to book the "Split the Trip" Street Deal (Save $25 Each) with a neighbor.');
    }
    if (plan) {
      setValue('message', `I am interested in enrolling in ${plan}. Please contact me with next steps.`);
    }
    const project = searchParams.get('project');
    if (project) {
      const matched = PROJECTS.find((p) => p.id === project || p.trackingId === project);
      if (matched) {
        setValue(
          'message',
          `I would like an estimate for a project similar to "${matched.title}" (${matched.neighborhood}).`
        );
      }
    }
  }, [searchParams, setValue]);

  function handleFileChange(e) {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const { nextFiles, errorMessage } = processPickedAttachments(picked, files, {
      maxCount: 5,
      allowVideo: true,
    });
    if (errorMessage) {
      toast.warning(errorMessage);
    }
    setFiles(nextFiles);
  }

  function removeFile(index) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  const onSubmit = async (data) => {
    // Honeypot spam trap: automated bots populate hidden fields; silently succeed without writing to DB/Formspree
    if (data.company_website && data.company_website.trim().length > 0) {
      toast.success('Message Sent Successfully!', {
        description: 'We will reach out to you within the next 2 hours.',
      });
      setSubmittedSuccess(true);
      return;
    }
    setIsSubmitting(true);
    try {
      const attachmentPaths = [];
      let failedUploads = 0;
      for (const file of files) {
        const sanitizedFile = await sanitizeAndWatermarkImage(file, {
          mode: 'client_private',
          accountNumber: null,
          email: data.email?.trim() || '',
          phone: data.phone?.trim() || '',
        });
        const ext = (sanitizedFile.name?.split('.').pop() || 'jpg').toLowerCase();
        const path = `contact/${crypto.randomUUID()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('nyp-attachments')
          .upload(path, sanitizedFile, { contentType: resolveUploadContentType(sanitizedFile) });
        if (!uploadErr) {
          attachmentPaths.push(path);
        } else {
          failedUploads += 1;
        }
      }
      if (failedUploads > 0) {
        toast.warning(`${failedUploads} file(s) could not be uploaded, but your message will still be sent.`);
      }

      const photoNote = attachmentPaths.length > 0 ? `\n\nAttached Photos/Videos (${attachmentPaths.length}): ${attachmentPaths.join(', ')}` : '';
      const addressLine = data.propertyAddress?.trim() ? `Property Address / ZIP: ${data.propertyAddress.trim()}\n` : '';
      const projectLine = selectedProject
        ? `Reference Project: ${selectedProject.title} (${selectedProject.trackingId} · ${selectedProject.neighborhood})\n`
        : '';
      const dbData = {
        name: data.name,
        email: data.email?.trim() || 'Not provided',
        phone: data.phone,
        interest: selectedProject
          ? `Free Photo/Video Estimate — ${selectedProject.title} (${selectedProject.trackingId})`
          : `Free Photo/Video Estimate (${data.urgency} · ${data.contactPreference})`,
        message: `${projectLine}Urgency / Timeframe: ${data.urgency}\nPreferred Contact: ${data.contactPreference}\n${addressLine}SMS Consent: ${data.smsConsent ? 'Yes' : 'No'}\nTerms Accepted: Yes\n\n${data.message}${photoNote}`,
      };

      const { error } = await supabase.from('contact_submissions').insert(dbData);
      if (error) console.warn('Supabase contact_submissions insert warning:', error);

      const res = await fetch('https://formspree.io/f/xqeooyyl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: data.name,
          email: data.email?.trim() || '',
          phone: data.phone,
          property_address: data.propertyAddress?.trim() || '',
          urgency: data.urgency,
          contact_preference: data.contactPreference,
          terms_accepted: Boolean(data.termsAccepted),
          sms_consent: Boolean(data.smsConsent),
          ...(selectedProject
            ? {
                project_name: selectedProject.title,
                project_id: selectedProject.trackingId,
                project_area: selectedProject.neighborhood,
              }
            : {}),
          message: data.message,
          attachments_count: attachmentPaths.length,
          attachment_paths: attachmentPaths.join(', '),
        }),
      });

      if (res.ok) {
        toast.success('Message Sent Successfully!', {
          description: 'We will reach out to you within the next 2 hours.',
        });
        setSubmittedSuccess(true);
        setFiles([]);
        if (fileInputRef.current) fileInputRef.current.value = '';
        reset({
          email: '',
          propertyAddress: '',
          urgency: 'Within 24–48 Hours',
          contactPreference: 'No Preference',
          termsAccepted: false,
          smsConsent: false,
        });
      } else {
        throw new Error('Formspree returned an error');
      }
    } catch {
      toast.error('Something went wrong.', { description: 'Please try again or call us directly at (706) 237-8184.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen pb-24">
      {/* Full-bleed Hero */}
      <section
        className="relative w-full px-4 py-20 md:py-28 text-center bg-cover bg-center bg-no-repeat mb-12 border-b-2 border-brand-gold shadow-[0_4px_20px_rgba(197,160,89,0.2)]"
        style={{ backgroundImage: `url(${storeFront})` }}
      >
        <div className="absolute inset-0 bg-[#0A0A0A]/80"></div>
        <div className="relative z-10 max-w-4xl mx-auto">
          <h1 className="text-4xl md:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6 drop-shadow-lg">
            Let&apos;s Get To Work.
          </h1>
          <div className="h-1 w-24 bg-brand-gold mx-auto mb-6"></div>
          <p className="text-xl text-[#CBD5E1] leading-relaxed max-w-2xl mx-auto drop-shadow-md">
            Send us photos for a free online estimate, or book an onsite evaluation with Charles.
          </p>
        </div>
      </section>

      {/* 24/7 Emergency Call Banner */}
      <section className="max-w-6xl mx-auto px-4 mb-10">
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
                The Last Repair Number You&apos;ll Ever Save &mdash; direct emergency callback within <span className="font-number font-bold">15 minutes</span>.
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

      {/* Two-Path Pricing Comparison */}
      <section className="max-w-6xl mx-auto px-4 mb-12">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-[#111111] border border-brand-gold/40 rounded-xl p-6">
            <span className="text-[11px] font-bold uppercase tracking-widest text-brand-gold">Option 1 &bull; Online / Remote</span>
            <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wide mt-1 mb-2">Free Photo Estimate</h3>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              Upload photos or short videos below. Great for standard repairs, drywall, doors, fixtures, and punch lists where we can quote from photos within 2 business hours.
            </p>
          </div>
          <Link
            to="/checkout?tier=diagnostic"
            className="block group bg-[#111111] border border-emerald-500/40 hover:border-emerald-400 rounded-xl p-6 transition-all hover:bg-[#151a18] flex flex-col justify-between"
          >
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">Option 2 &bull; In-Person</span>
              <h3 className="text-xl text-white group-hover:text-emerald-300 font-heading font-bold uppercase tracking-wide mt-1 mb-2 font-number transition-colors">$100 Onsite Evaluation (100% Credited)</h3>
              <p className="text-sm text-[#CBD5E1] leading-relaxed mb-4">
                Best for hidden leaks, appliance diagnostics, exterior water-intrusion checks, or multi-room scopes. Your <span className="font-number font-bold text-white">$100</span> fee is credited <span className="font-number font-bold text-white">100%</span> toward your completed repair if approved within 30 days.
              </p>
            </div>
            <span className="inline-flex items-center justify-center bg-emerald-500/15 group-hover:bg-emerald-500 text-emerald-300 group-hover:text-[#0A0A0A] border border-emerald-500/40 font-heading font-bold uppercase tracking-wider text-xs px-4 py-2.5 rounded-lg transition-all w-fit">
              Book $100 Onsite Evaluation &rarr;
            </span>
          </Link>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4">
        <div className="flex flex-col md:flex-row gap-12">
          {/* Contact Info Sidebar */}
          <div className="w-full md:w-1/3 bg-[#111111]/90 border border-white/10 p-8 rounded-xl shadow-lg h-fit space-y-6">
            <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider border-b border-white/10 pb-4">Reach Out Directly</h2>

            <div>
              <h3 className="text-[#CBD5E1] text-xs uppercase tracking-wider mb-1 font-bold">Office Address</h3>
              <p className="inline-flex items-start gap-2 text-white font-semibold text-sm">
                <MapPin className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                <span>{SITE_CONFIG.addressDisplay}</span>
              </p>
            </div>

            <div>
              <h3 className="text-[#CBD5E1] text-xs uppercase tracking-wider mb-1 font-bold">Service Area</h3>
              <p className="text-white font-semibold text-sm">Proudly serving Rome, Floyd County &amp; surrounding areas.</p>
            </div>

            <div>
              <h3 className="text-[#CBD5E1] text-xs uppercase tracking-wider mb-1 font-bold">Call or Text Photos</h3>
              <a href={SITE_CONFIG.phoneHref} className="inline-flex items-center gap-2 text-brand-gold text-xl font-number font-bold hover:text-white transition-colors">
                <Phone className="w-5 h-5 shrink-0" />
                <span>{SITE_CONFIG.phoneDisplay}</span>
              </a>
            </div>

            <div>
              <h3 className="text-[#CBD5E1] text-xs uppercase tracking-wider mb-1 font-bold">Email Us</h3>
              <a href={`mailto:${SITE_CONFIG.email}`} className="inline-flex items-center gap-2 text-brand-gold hover:text-white transition-colors break-all text-sm">
                <Mail className="w-4 h-4 shrink-0" />
                <span>{SITE_CONFIG.email}</span>
              </a>
            </div>

            <div className="space-y-2">
              <h3 className="text-[#CBD5E1] text-xs uppercase tracking-wider mb-1 font-bold">Availability</h3>
              <p className="text-white font-bold flex items-center gap-2 text-sm">
                <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>24/7 Emergency Response</span>
              </p>
              <div className="pt-2 border-t border-white/10 text-sm text-white space-y-1 font-number">
                <p className="font-bold flex items-center gap-2 text-brand-gold text-xs uppercase tracking-wider">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>Standard Business Hours</span>
                </p>
                <p>Mon–Fri 7:00 a.m.–7:00 p.m.</p>
                <p>Sat–Sun 12:00 p.m.–5:00 p.m.</p>
              </div>
            </div>

            <div className="pt-4 border-t border-white/10">
              <p className="text-xs text-[#CBD5E1] mb-2">Have a fixed target budget in mind?</p>
              <Link
                to="/name-your-price"
                className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-gold hover:text-white transition-colors"
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Try Optional Budget Estimator &rarr;</span>
              </Link>
            </div>
          </div>

          {/* Contact Form */}
          <div id="estimate-form" className="w-full md:w-2/3 bg-[#111111] p-8 md:p-12 rounded-xl shadow-2xl border border-white/10 scroll-mt-24">
            <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider mb-2">Free Photo / Video Estimate</h2>
            <p className="text-xs text-[#CBD5E1] mb-6">Fields marked with <span className="text-brand-gold font-bold">*</span> are required.</p>

            {selectedProject && !submittedSuccess && (
              <div className="mb-8 rounded-xl border border-brand-gold/40 bg-[#0A0A0A] overflow-hidden">
                {selectedProject.beforeImage && selectedProject.afterImage ? (
                  <div className="grid grid-cols-2 h-44 sm:h-52 relative">
                    <div className="relative overflow-hidden border-r border-black">
                      <img
                        src={selectedProject.beforeImage}
                        alt={`Before: ${selectedProject.imageAlt}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2.5 left-2.5 bg-black/85 text-white text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                        Before
                      </span>
                    </div>
                    <div className="relative overflow-hidden">
                      <img
                        src={selectedProject.afterImage}
                        alt={`After: ${selectedProject.imageAlt}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2.5 right-2.5 bg-brand-gold text-[#0A0A0A] text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                        After
                      </span>
                    </div>
                    <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
                      www.naileditpropertysolutions.com
                    </span>
                  </div>
                ) : (
                  <div className="relative h-44 sm:h-52 overflow-hidden">
                    <img
                      src={selectedProject.combinedImage}
                      alt={selectedProject.imageAlt}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
                      www.naileditpropertysolutions.com
                    </span>
                  </div>
                )}
                <div className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-block text-[10px] font-bold uppercase tracking-widest text-brand-gold mb-1">
                      Selected Project Reference &bull; {selectedProject.neighborhood}
                    </span>
                    <h3 className="text-sm sm:text-base text-white font-heading font-bold uppercase tracking-wide">
                      {selectedProject.title}
                    </h3>
                    <p className="text-xs text-[#CBD5E1] mt-0.5">
                      This project name will be attached to your estimate request.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissedProjectId(selectedProject.id)}
                    aria-label="Remove project reference"
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md border border-white/15 text-[#CBD5E1] hover:text-white hover:border-brand-gold cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {submittedSuccess ? (
              <div className="bg-[#0A0A0A] border border-brand-gold/50 rounded-xl p-8 text-center space-y-5">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <h3 className="text-2xl text-white font-heading font-bold uppercase tracking-wider">
                  Message Sent!
                </h3>
                <p className="text-base text-[#CBD5E1] max-w-md mx-auto leading-relaxed">
                  Your message has been sent successfully. We will reach out to you within the next 2 hours. Thank you for choosing Nailed It Property Solutions.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                  <Link
                    to="/"
                    className="gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-6 py-3.5 rounded-md hover:opacity-90 transition-opacity"
                  >
                    Continue Browsing the Site
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSubmittedSuccess(false)}
                    className="border border-white/20 text-[#CBD5E1] hover:text-white hover:border-brand-gold font-heading font-bold uppercase tracking-wider text-xs px-6 py-3.5 rounded-md cursor-pointer transition-colors"
                  >
                    Send Another Request
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
                {/* Hidden honeypot field to block automated outreach spam */}
                <div
                  aria-hidden="true"
                  style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden', opacity: 0, pointerEvents: 'none' }}
                >
                  <label htmlFor="contact-company-website">Company Website</label>
                  <input
                    id="contact-company-website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    {...register('company_website')}
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label htmlFor="name" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">
                      Name <span className="text-brand-gold">*</span>
                    </label>
                    <input
                      type="text"
                      id="name"
                      required
                      {...register('name')}
                      placeholder="Your name"
                      className={`w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors ${errors.name ? 'border-red-500' : ''}`}
                    />
                    {errors.name && <p className="text-red-400 text-xs mt-1">{errors.name.message}</p>}
                  </div>
                  <div>
                    <label htmlFor="phone" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">
                      Phone Number <span className="text-brand-gold">*</span>
                    </label>
                    <input
                      type="tel"
                      id="phone"
                      required
                      {...register('phone')}
                      placeholder="(706) 555-0199"
                      className={`w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors ${errors.phone ? 'border-red-500' : ''}`}
                    />
                    {errors.phone && <p className="text-red-400 text-xs mt-1">{errors.phone.message}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label htmlFor="email" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">
                      Email Address {selectedPreference === 'Email' && <span className="text-brand-gold">*</span>}
                    </label>
                    <input
                      type="email"
                      id="email"
                      required={selectedPreference === 'Email'}
                      {...register('email')}
                      placeholder="you@example.com"
                      className={`w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors ${errors.email ? 'border-red-500' : ''}`}
                    />
                    {errors.email && <p className="text-red-400 text-xs mt-1">{errors.email.message}</p>}
                  </div>
                  <div>
                    <label htmlFor="propertyAddress" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">
                      Property Address / ZIP
                    </label>
                    <input
                      type="text"
                      id="propertyAddress"
                      {...register('propertyAddress')}
                      placeholder="e.g. 412 Broad St, Rome, GA 30161"
                      className="w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">
                    Urgency / Timeframe <span className="text-brand-gold">*</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {URGENCY_OPTIONS.map((option) => {
                      const active = selectedUrgency === option;
                      return (
                        <label
                          key={option}
                          className={`flex items-center justify-center rounded-md border px-3 py-3 text-xs sm:text-sm font-bold uppercase tracking-wider cursor-pointer transition-all text-center ${
                            active
                              ? 'border-brand-gold bg-brand-gold/15 text-brand-gold shadow-[0_0_12px_rgba(197,160,89,0.2)]'
                              : 'border-white/15 bg-[#0A0A0A] text-[#CBD5E1] hover:border-white/30'
                          }`}
                        >
                          <input
                            type="radio"
                            value={option}
                            required
                            {...register('urgency')}
                            className="sr-only"
                          />
                          <span>{option}</span>
                        </label>
                      );
                    })}
                  </div>
                  {errors.urgency && <p className="text-red-400 text-xs mt-1">{errors.urgency.message}</p>}
                </div>

                <div>
                  <span className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">
                    Preferred Contact Method <span className="text-brand-gold">*</span>
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {CONTACT_METHOD_OPTIONS.map((option) => {
                      const active = selectedPreference === option;
                      return (
                        <label
                          key={option}
                          className={`flex items-center justify-center rounded-md border px-3 py-3 text-xs sm:text-sm font-bold uppercase tracking-wider cursor-pointer transition-all ${
                            active
                              ? 'border-brand-gold bg-brand-gold/15 text-brand-gold shadow-[0_0_12px_rgba(197,160,89,0.2)]'
                              : 'border-white/15 bg-[#0A0A0A] text-[#CBD5E1] hover:border-white/30'
                          }`}
                        >
                          <input
                            type="radio"
                            value={option}
                            required
                            {...register('contactPreference')}
                            className="sr-only"
                          />
                          <span>{option}</span>
                        </label>
                      );
                    })}
                  </div>
                  {errors.contactPreference && <p className="text-red-400 text-xs mt-1">{errors.contactPreference.message}</p>}
                </div>

                <div>
                  <label htmlFor="message" className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">
                    Description <span className="text-brand-gold">*</span>
                  </label>
                  <textarea
                    id="message"
                    rows="4"
                    required
                    placeholder="Describe what needs repair, maintenance, or an estimate..."
                    {...register('message')}
                    className={`w-full bg-[#0A0A0A] border border-white/15 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold transition-colors ${errors.message ? 'border-red-500' : ''}`}
                  ></textarea>
                  {errors.message && <p className="text-red-400 text-xs mt-1">{errors.message.message}</p>}
                </div>

                {/* Multi-Photo / Video Upload Dropzone */}
                <div>
                  <label className="block text-sm font-bold text-[#CBD5E1] uppercase tracking-wider mb-2">
                    Upload Photos or Short Videos (Optional &mdash; Up to 5 files)
                  </label>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="bg-[#0A0A0A] border-2 border-dashed border-brand-gold/45 hover:border-brand-gold rounded-xl p-5 text-center cursor-pointer transition-colors"
                  >
                    <Upload className="w-6 h-6 text-brand-gold mx-auto mb-2" />
                    <p className="text-sm text-white font-semibold">Click to attach repair photos or videos</p>
                    <p className="text-xs text-[#CBD5E1] mt-1">JPG, PNG, WEBP, MP4 or MOV (Max 25MB each)</p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,.heic,.heif,video/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                    <Lock className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                    <span>Privacy protected: hidden GPS location and camera metadata are automatically stripped from your photos before upload.</span>
                  </p>

                  {files.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-3">
                      {files.map((f, i) => (
                        <span key={i} className="inline-flex items-center gap-2 bg-[#0A0A0A] border border-white/15 px-3 py-1 rounded-full text-xs text-[#CBD5E1]">
                          <span>{f.name.slice(0, 22)}</span>
                          <button type="button" onClick={() => removeFile(i)} className="text-red-400 hover:text-red-300 cursor-pointer" aria-label="Remove file">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="flex items-start gap-3 p-3.5 rounded-lg bg-[#0A0A0A] border border-white/15 cursor-pointer">
                      <input
                        type="checkbox"
                        required
                        {...register('termsAccepted')}
                        className="mt-0.5 w-4 h-4 accent-brand-gold shrink-0"
                      />
                      <span className="text-xs text-[#CBD5E1] leading-relaxed">
                        I agree to the{' '}
                        <Link to="/terms" className="text-brand-gold hover:underline font-semibold">Terms of Service</Link>{' '}
                        and{' '}
                        <Link to="/privacy" className="text-brand-gold hover:underline font-semibold">Privacy Policy</Link>.{' '}
                        <span className="text-brand-gold font-bold">*</span>
                      </span>
                    </label>
                    {errors.termsAccepted && <p className="text-red-400 text-xs mt-1">{errors.termsAccepted.message}</p>}
                  </div>

                  <div>
                    <label className="flex items-start gap-3 p-3.5 rounded-lg bg-[#0A0A0A] border border-white/15 cursor-pointer">
                      <input
                        type="checkbox"
                        required={selectedPreference === 'SMS'}
                        {...register('smsConsent')}
                        className="mt-0.5 w-4 h-4 accent-brand-gold shrink-0"
                      />
                      <span className="text-xs text-[#CBD5E1] leading-relaxed">
                        I consent to receive SMS estimate and dispatch updates from Nailed It Property Solutions LLC. Message &amp; data rates may apply. Reply STOP to opt out, HELP for help.
                        {selectedPreference === 'SMS' && <span className="text-brand-gold font-bold"> *</span>}
                      </span>
                    </label>
                    {errors.smsConsent && <p className="text-red-400 text-xs mt-1">{errors.smsConsent.message}</p>}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-track="Contact: Submit Free Estimate"
                  className="w-full gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-8 py-4 rounded-md transition-all text-lg shadow-lg disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSubmitting ? 'Uploading & Sending...' : 'Request Free Photo Estimate'}
                </button>

                <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-[#CBD5E1] pt-1 font-number">
                  <span className="inline-flex items-center gap-1"><Award className="w-3.5 h-3.5 text-brand-gold" /> {SITE_CONFIG.workmanshipGuarantee}</span>
                  <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-brand-gold" /> Insured &amp; COI Ready</span>
                  <span>Response within 2 business hours</span>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

export default Contact;
