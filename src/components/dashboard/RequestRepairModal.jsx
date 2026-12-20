import { useState, useRef, useEffect, useMemo } from 'react';
import { Wrench, Upload, X, AlertTriangle, Image as ImageIcon, Lock } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { toast } from 'sonner';
import { formatPropertyAddress } from '../../utils/propertyLabel';
import {
  formatFileSize,
  processPickedAttachments,
  resolveUploadContentType,
} from '../../utils/photoAttachments';
import { sanitizeAndWatermarkImage } from '../../utils/imageSanitizer';

function PhotoPreviewCard({ file, onRemove }) {
  const previewUrl = useMemo(() => URL.createObjectURL(file), [file]);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  return (
    <div className="relative bg-[#0A0A0A] border border-white/15 rounded-xl p-2 flex items-center gap-2.5 overflow-hidden">
      <div className="w-12 h-12 rounded-lg bg-[#161616] border border-white/10 flex items-center justify-center overflow-hidden shrink-0">
        {previewUrl && !imgFailed ? (
          <img
            src={previewUrl}
            alt={file.name || 'Attached photo'}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <ImageIcon className="w-5 h-5 text-brand-gold" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-white truncate m-0">{file.name || 'photo'}</p>
        <p className="text-[11px] text-[#9CA3AF] m-0 mt-0.5">{formatFileSize(file.size)}</p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${file.name || 'photo'}`}
        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-red-400 hover:text-red-300 hover:bg-white/5 shrink-0 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export function RequestRepairModal({
  open,
  onClose,
  properties = [],
  userId,
  customerAccountNumber = '',
  customerEmail = '',
  customerPhone = '',
  defaultPropertyId = '',
  onCreated,
}) {
  const [propertyId, setPropertyId] = useState(
    defaultPropertyId && defaultPropertyId !== 'all' ? defaultPropertyId : properties[0]?.id || ''
  );
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('General Repair');
  const [priority, setPriority] = useState('routine');
  const [preferredWindow, setPreferredWindow] = useState('');
  const [accessNotes, setAccessNotes] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    const nextPropId =
      defaultPropertyId && defaultPropertyId !== 'all'
        ? defaultPropertyId
        : properties[0]?.id || '';
    Promise.resolve().then(() => {
      if (active) setPropertyId(nextPropId);
    });
    return () => { active = false; };
  }, [open, defaultPropertyId, properties]);

  if (!open) return null;

  function handleFileChange(e) {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const { nextFiles, errorMessage } = processPickedAttachments(picked, files, {
      maxCount: 5,
      allowVideo: false,
    });
    setFiles(nextFiles);
    setFileError(errorMessage);
    if (errorMessage) {
      toast.warning(errorMessage);
    }
  }

  function removeFile(idx) {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
    setFileError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast.error('Please enter a short title and description of the issue.');
      return;
    }

    setSubmitting(true);
    try {
      const uploadedPaths = [];
      for (const file of files) {
        const sanitizedFile = await sanitizeAndWatermarkImage(file, {
          mode: 'client_private',
          accountNumber: customerAccountNumber,
          email: customerEmail,
          phone: customerPhone,
        });
        const ext = (sanitizedFile.name?.split('.').pop() || 'jpg').toLowerCase();
        const storagePath = `work-orders/${userId}/${crypto.randomUUID()}.${ext}`;
        const contentType = resolveUploadContentType(sanitizedFile);
        const { error: uploadErr } = await supabase.storage
          .from('property-records')
          .upload(storagePath, sanitizedFile, { contentType });
        if (uploadErr) {
          throw new Error(`Could not upload "${file.name || 'photo'}": ${uploadErr.message}`);
        }
        uploadedPaths.push(storagePath);
      }

      const extraMeta = [
        category ? `Category: ${category}` : '',
        preferredWindow.trim() ? `Preferred Window: ${preferredWindow.trim()}` : '',
        accessNotes.trim() ? `Access / Pets: ${accessNotes.trim()}` : '',
      ].filter(Boolean).join('\n');

      const { error } = await supabase.from('work_orders').insert({
        customer_id: userId,
        property_id: propertyId || properties[0]?.id || null,
        title: title.trim(),
        description: extraMeta ? `${description.trim()}\n\n${extraMeta}` : description.trim(),
        priority,
        status: 'pending',
        attachments: uploadedPaths,
      });

      if (error) throw error;

      toast.success('Service request submitted — our team will follow up shortly.');
      setTitle('');
      setDescription('');
      setPreferredWindow('');
      setAccessNotes('');
      setPriority('routine');
      setFiles([]);
      onCreated?.();
      onClose();
    } catch (err) {
      toast.error(err.message || 'Failed to submit repair request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-start justify-center pt-20 sm:pt-24 p-4 overflow-y-auto">
      <div className="bg-[#111111] border border-brand-gold/40 rounded-2xl max-w-lg w-full p-6 md:p-8 pb-0 md:pb-0 shadow-2xl space-y-5 mb-8 text-white max-h-[85vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-gold/15 border border-brand-gold/40 flex items-center justify-center text-brand-gold">
              <Wrench className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white">
                Request a Repair
              </h3>
              <p className="text-xs text-[#CBD5E1]">Submit directly to your Command Center</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-[#CBD5E1] hover:text-white p-1 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {properties.length > 0 && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">Property</label>
              <select
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold"
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {formatPropertyAddress(p)} ({p.city})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">Trade / Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold"
            >
              <option value="General Repair">General Repair</option>
              <option value="Plumbing">Plumbing</option>
              <option value="Electrical">Electrical</option>
              <option value="HVAC">HVAC</option>
              <option value="Appliance">Appliance</option>
              <option value="Carpentry / Doors">Carpentry / Doors</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">Preferred Date / Window</label>
              <input
                type="text"
                value={preferredWindow}
                onChange={(e) => setPreferredWindow(e.target.value)}
                placeholder="e.g. Tue morning 9a–12p"
                className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">Gate Code / Pets / Access</label>
              <input
                type="text"
                value={accessNotes}
                onChange={(e) => setAccessNotes(e.target.value)}
                placeholder="e.g. Lockbox 1234, dog inside"
                className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
              />
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#94A3B8] leading-snug">
                <Lock className="w-3 h-3 text-brand-gold shrink-0" />
                <span>Restricted to active dispatch and automatically hidden once your job is completed.</span>
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">Urgency Level</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'routine', label: 'Routine' },
                { id: 'urgent', label: 'Urgent' },
                { id: 'emergency', label: '24/7 Emergency' },
              ].map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setPriority(u.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-bold uppercase tracking-wider border transition-colors cursor-pointer ${
                    priority === u.id
                      ? u.id === 'emergency'
                        ? 'bg-red-600 border-red-500 text-white'
                        : 'bg-brand-gold border-brand-gold text-[#0A0A0A]'
                      : 'bg-[#0A0A0A] border-white/15 text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {u.label}
                </button>
              ))}
            </div>
            {priority === 'emergency' && (
              <p className="text-[11px] text-red-300 mt-1.5 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>For active leaks or hazards, also call <a href="tel:+17062378184" className="underline font-bold font-number">(706) 237-8184</a> immediately.</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">Issue Title</label>
            <input
              type="text"
              required
              placeholder="e.g. Kitchen sink P-trap leak"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">Details</label>
            <textarea
              rows={3}
              required
              placeholder="Describe the location, symptoms, or access notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
            />
          </div>

          <div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-[44px] inline-flex items-center gap-2 bg-[#0A0A0A] border border-dashed border-brand-gold/50 hover:border-brand-gold rounded-lg px-4 py-2 text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              <Upload className="w-4 h-4 text-brand-gold" />
              <span>
                {files.length > 0
                  ? `Attach Diagnostic Photos (${files.length}/5)`
                  : 'Attach Diagnostic Photos (Max 5)'}
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/*,.heic,.heif"
              onChange={handleFileChange}
              className="hidden"
            />
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#94A3B8] leading-snug">
              <Lock className="w-3.5 h-3.5 text-brand-gold shrink-0" />
              <span>Privacy protected: hidden GPS location and camera metadata are automatically stripped from your photos before upload.</span>
            </p>
            {fileError && (
              <p className="text-xs text-red-400 mt-1.5" role="alert">
                {fileError}
              </p>
            )}
            {files.length > 0 && (
              <div className="mt-3 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-gold m-0">
                  Attached Photos ({files.length}/5)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {files.map((f, i) => (
                    <PhotoPreviewCard
                      key={`${f.name}-${f.size}-${f.lastModified}-${i}`}
                      file={f}
                      onRemove={() => removeFile(i)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="sticky bottom-0 bg-[#111111] flex justify-end gap-3 pt-3 pb-6 md:pb-8 border-t border-white/10">
            <button type="button" onClick={onClose} className="px-4 py-2.5 text-xs font-bold uppercase text-[#CBD5E1] hover:text-white cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-6 py-2.5 rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Repair Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
