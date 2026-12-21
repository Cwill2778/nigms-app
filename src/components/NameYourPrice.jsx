import { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Paperclip, Check, Lock } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { processPickedAttachments, resolveUploadContentType } from '../utils/photoAttachments';
import { sanitizeAndWatermarkImage } from '../utils/imageSanitizer';
import './NameYourPrice.css';

const MIN_PRICE = 175;
const MAX_PRICE = 2500;

const URGENCY_OPTIONS = [
  'Emergency / Today',
  'Within 24–48 Hours',
  'This Week / Flexible',
];

const nypSchema = z.object({
  description: z.string().min(5, 'Please describe what you need done.'),
  urgency: z.enum(['Emergency / Today', 'Within 24–48 Hours', 'This Week / Flexible']),
  name: z.string().min(2, 'Please enter your name.'),
  phone: z.string().optional(),
  email: z.string().email('Invalid email address').optional().or(z.literal('')),
  company_website: z.string().optional(),
  price: z.preprocess(
    (val) => {
      if (val === '' || val === null || val === undefined) return undefined;
      const num = Number(val);
      return Number.isFinite(num) ? num : NaN;
    },
    z
      .number({
        required_error: `Please enter a valid budget between $${MIN_PRICE} and $${MAX_PRICE.toLocaleString()}.`,
        invalid_type_error: `Please enter a valid numeric budget between $${MIN_PRICE} and $${MAX_PRICE.toLocaleString()}.`,
      })
      .min(MIN_PRICE, `Minimum budget is $${MIN_PRICE}.`)
      .max(MAX_PRICE, `Maximum budget is $${MAX_PRICE.toLocaleString()}.`)
  ),
}).refine(data => data.phone || data.email, {
  message: 'Please provide either a phone number or an email address.',
  path: ['phone'],
});

function NameYourPrice({ hideTitle = false }) {
  const [files, setFiles] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const fileInputRef = useRef(null);

  const { register, handleSubmit, control, reset, setValue, watch, formState: { errors } } = useForm({
    resolver: zodResolver(nypSchema),
    defaultValues: {
      description: '',
      urgency: 'Within 24–48 Hours',
      name: '',
      phone: '',
      email: '',
      company_website: '',
      price: 250,
    }
  });

  const watchPrice = watch('price');
  const watchUrgency = watch('urgency');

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
    // Honeypot spam trap: bots fill hidden fields; silently accept without saving to Supabase
    if (data.company_website && data.company_website.trim().length > 0) {
      toast.success('Request Submitted Successfully!');
      setSubmitted(true);
      return;
    }
    setIsSubmitting(true);
    try {
      const attachmentPaths = [];
      for (const file of files) {
        const sanitizedFile = await sanitizeAndWatermarkImage(file, {
          mode: 'client_private',
          accountNumber: null,
          email: data.email?.trim() || '',
          phone: data.phone?.trim() || '',
        });
        const ext = (sanitizedFile.name?.split('.').pop() || 'jpg').toLowerCase();
        const path = `${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('nyp-attachments')
          .upload(path, sanitizedFile, { contentType: resolveUploadContentType(sanitizedFile) });
        if (!uploadError) attachmentPaths.push(path);
      }

      const { error: insertError } = await supabase.from('name_your_price').insert({
        customer_name: data.name.trim(),
        customer_phone: data.phone?.trim() || null,
        customer_email: data.email?.trim() || null,
        description: `[Urgency: ${data.urgency}]\n${data.description.trim()}`,
        offered_price: Math.round(Number(data.price) * 100), // store in cents
        attachments: attachmentPaths.length > 0 ? attachmentPaths : [],
        terms_accepted: true,
      });

      if (insertError) throw insertError;

      toast.success('Request Submitted Successfully!');
      setSubmitted(true);
    } catch (err) {
      toast.error('Something went wrong.', { description: err?.message || 'Please try again or call us.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <section className="nyp-section" id="name-your-price">
        <div className="nyp-success">
          <span className="nyp-success-icon"><Check className="w-6 h-6" /></span>
          <h2>We Got It!</h2>
          <p>We&rsquo;ll review your request and reach out shortly. If your price works, we&rsquo;ll get you scheduled.</p>
          <button className="nyp-submit" onClick={() => { setSubmitted(false); reset(); setFiles([]); }}>
            Submit Another Request
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="nyp-section" id="name-your-price">
      <div className="nyp-container">
        {!hideTitle && <h2 className="nyp-title">Budget Estimator</h2>}
        <p className="nyp-subtitle">Tell us what you need and your target budget. No commitment.</p>

        <form className="nyp-form" onSubmit={handleSubmit(onSubmit)}>
          {/* Hidden honeypot field to trap automated spam bots */}
          <div
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden', opacity: 0, pointerEvents: 'none' }}
          >
            <label htmlFor="nyp-company-website">Company Website</label>
            <input
              id="nyp-company-website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              {...register('company_website')}
            />
          </div>
          <textarea
            required
            {...register('description')}
            placeholder="What do you need done?"
            rows={3}
            className={errors.description ? 'input-error' : ''}
          />
          {errors.description && <span className="error-text" style={{ color: '#f87171', fontSize: '0.8rem', display: 'block', marginTop: '-8px' }}>{errors.description.message}</span>}

          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#CBD5E1] mb-1.5">
              Urgency / Timeframe <span className="text-brand-gold">*</span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {URGENCY_OPTIONS.map((option) => {
                const active = watchUrgency === option;
                return (
                  <label
                    key={option}
                    className={`flex items-center justify-center rounded-lg border px-2.5 py-2.5 text-[11px] font-bold uppercase tracking-wider cursor-pointer transition-all text-center ${
                      active
                        ? 'border-brand-gold bg-brand-gold/15 text-brand-gold'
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
          </div>

          <div className="nyp-price-section">
            <label htmlFor="nyp-budget-input">Your budget</label>
            <div className="nyp-price-row">
              <span className="nyp-dollar">$</span>
              <Controller
                name="price"
                control={control}
                render={({ field }) => (
                  <input
                    id="nyp-budget-input"
                    type="number"
                    className="nyp-price-input"
                    value={field.value ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        field.onChange('');
                      } else {
                        const parsed = Number(raw);
                        field.onChange(Number.isFinite(parsed) ? parsed : raw);
                      }
                    }}
                    onBlur={(e) => {
                      const raw = e.target.value;
                      if (raw === '' || Number.isNaN(Number(raw))) return;
                      const val = Math.round(Number(raw));
                      field.onChange(Math.min(Math.max(val, MIN_PRICE), MAX_PRICE));
                    }}
                  />
                )}
              />
            </div>
            {errors.price && (
              <span className="error-text" style={{ color: '#f87171', fontSize: '0.8rem', display: 'block', marginTop: '4px' }}>
                {errors.price.message}
              </span>
            )}
            <input
              type="range"
              aria-label="Budget slider"
              className="nyp-slider"
              min={MIN_PRICE}
              max={MAX_PRICE}
              step={25}
              value={typeof watchPrice === 'number' && Number.isFinite(watchPrice) ? Math.min(Math.max(watchPrice, MIN_PRICE), MAX_PRICE) : MIN_PRICE}
              onChange={(e) => setValue('price', parseInt(e.target.value))}
            />
            <div className="nyp-price-range"><span>${MIN_PRICE}</span><span>${MAX_PRICE.toLocaleString()}</span></div>
            <div className="mt-3 pt-3 border-t border-white/10 text-[11px] text-[#CBD5E1] space-y-1 font-number">
              <p className="text-brand-gold font-bold uppercase tracking-wider text-[10px]">Typical Job Ranges (Rome, GA):</p>
              <p>&bull; Minor door, trim, hardware, or fixture fix: <strong className="text-white">$175–$300</strong></p>
              <p>&bull; Drywall patch, exterior repair, or appliance repair: <strong className="text-white">$300–$650</strong></p>
              <p>&bull; Deck repair, unit turnover, or multi-task bundle: <strong className="text-white">$650–$2,500</strong></p>
            </div>
          </div>

          <div className="nyp-contact-row">
            <div>
              <input type="text" required {...register('name')} placeholder="Your name *" className={errors.name ? 'input-error' : ''} />
              {errors.name && <span className="error-text" style={{ color: '#f87171', fontSize: '0.8rem' }}>{errors.name.message}</span>}
            </div>
            <div>
              <input type="tel" {...register('phone')} placeholder="Phone" className={errors.phone ? 'input-error' : ''} />
              {errors.phone && <span className="error-text" style={{ color: '#f87171', fontSize: '0.8rem' }}>{errors.phone.message}</span>}
            </div>
            <div>
              <input type="email" {...register('email')} placeholder="Email" className={errors.email ? 'input-error' : ''} />
              {errors.email && <span className="error-text" style={{ color: '#f87171', fontSize: '0.8rem' }}>{errors.email.message}</span>}
            </div>
          </div>
          <p className="text-[11px] text-[#CBD5E1] -mt-1 leading-snug">
            Provide at least a phone number or email address so we can respond. By providing your phone number, you agree to receive service and appointment texts from Nailed It Property Solutions. Reply STOP to opt out.
          </p>

          <div className="nyp-upload-row">
            <button type="button" className="nyp-upload-btn" onClick={() => fileInputRef.current?.click()}>
              <Paperclip className="w-4 h-4 text-brand-gold" />
              <span>Add Photo/Video</span>
            </button>
            <input ref={fileInputRef} type="file" multiple accept="image/*,.heic,.heif,video/*" onChange={handleFileChange} style={{ display: 'none' }} />
            {files.length > 0 && <span className="nyp-file-count">{files.length} file{files.length > 1 ? 's' : ''} attached</span>}
          </div>
          <p className="flex items-center gap-1.5 text-[11px] text-[#94A3B8] -mt-1 mb-2 leading-snug">
            <Lock className="w-3.5 h-3.5 text-brand-gold shrink-0" />
            <span>Privacy protected: hidden GPS location and camera metadata are automatically stripped from your photos before upload.</span>
          </p>

          {files.length > 0 && (
            <div className="nyp-file-list">
              {files.map((f, i) => (
                <span key={i} className="nyp-file-tag">{f.name.substring(0, 20)} <button type="button" onClick={() => removeFile(i)}>&times;</button></span>
              ))}
            </div>
          )}

          <button type="submit" data-track="Budget Estimator: Submit" className="nyp-submit" disabled={isSubmitting}>
            {isSubmitting ? 'Sending...' : 'Submit Budget Request'}
          </button>

          <p className="text-[11px] text-emerald-300/90 text-center leading-snug font-number">
            Response time: We review every Budget Estimator request within <strong className="text-white">2 business hours</strong> (for urgent same-day needs, call <a href="tel:+17062378184" className="text-brand-gold hover:underline font-bold">(706) 237-8184</a>).
          </p>
          <p className="text-[11px] text-[#CBD5E1] text-center leading-snug">
            Submitted budgets are non-binding project requests until confirmed on-site or via written estimate.
          </p>
          <p className="nyp-terms-notice">By submitting, you agree to our <Link to="/terms#name-your-price-terms">Terms of Use</Link>.</p>
        </form>
      </div>
    </section>
  );
}

export default NameYourPrice;
