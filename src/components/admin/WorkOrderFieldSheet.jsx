import { useState, useEffect } from 'react';
import { Plus, Trash2, Upload, FileText, Clock, CheckSquare, PenTool, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { getEasternDateISO } from '../../utils/date';
import { PrintPortal } from '../print/PrintPortal';
import { triggerPortalPrint } from '../../utils/print';
import { SITE_CONFIG } from '../../config/site';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';
import { getEffectiveHourlyRate, STANDARD_HOURLY_RATE } from '../../utils/pricing';
import { syncInvoiceToVerifiedHistory, resolvePortalPropertyIdForCrmProperty } from '../../utils/verifiedHistorySync';
import { sanitizeAndWatermarkImage } from '../../utils/imageSanitizer';
import { resolveUploadContentType } from '../../utils/photoAttachments';
import { resolveSignedUrl, resolveSignedUrlsBatch } from '../../lib/storageUrls';

const FLOYD_COUNTY_TAX_RATE = 0.07;

function generateInvoiceNumber() {
  const ymd = getEasternDateISO().replace(/-/g, '');
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `NIPS-INV-${ymd}-${rand}`;
}

export function WorkOrderFieldSheet({ order, onUpdateField, currentAdmin = null }) {
  const storageKey = `nips_wo_field_${order.id}`;

  const [materials, setMaterials] = useState([]);
  const [matForm, setMatForm] = useState({ item_name: '', quantity: '1', unit_cost: '', billable_price: '', taxable: true });
  const [checklist, setChecklist] = useState(() => {
    if (Array.isArray(order.checklist)) return order.checklist;
    try {
      return JSON.parse(localStorage.getItem(`${storageKey}_checklist`) || '[]');
    } catch {
      return [];
    }
  });
  const [newCheckItem, setNewCheckItem] = useState('');
  const [signoffName, setSignoffName] = useState(() => order.signoff_name || localStorage.getItem(`${storageKey}_signoff_name`) || '');
  const [signedOffAt, setSignedOffAt] = useState(() => order.signed_off_at || localStorage.getItem(`${storageKey}_signed_off_at`) || '');

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photos, setPhotos] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`${storageKey}_photos`) || '[]');
    } catch {
      return [];
    }
  });
  const [photoSignedUrls, setPhotoSignedUrls] = useState({});
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [deductingHours, setDeductingHours] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const businessAddress = useBusinessAddress();

  useEffect(() => {
    let active = true;
    async function loadMaterials() {
      const { data, error } = await supabase
        .from('work_order_materials')
        .select('*')
        .eq('work_order_id', order.id)
        .order('created_at', { ascending: true });
      if (!error && active && data) {
        setMaterials(data);
      } else if (active) {
        try {
          setMaterials(JSON.parse(localStorage.getItem(`${storageKey}_materials`) || '[]'));
        } catch {
          setMaterials([]);
        }
      }
    }
    loadMaterials();
    return () => { active = false; };
  }, [order.id, storageKey]);

  useEffect(() => {
    let active = true;
    const paths = photos.map((p) => p.storagePath).filter(Boolean);
    if (paths.length === 0) return () => { active = false; };
    resolveSignedUrlsBatch(paths, 'property-records', order.customer_id || null).then((map) => {
      if (active) setPhotoSignedUrls(map);
    });
    return () => { active = false; };
  }, [photos, order.customer_id]);

  async function handleAddMaterial(e) {
    e.preventDefault();
    if (!matForm.item_name.trim()) return;
    const row = {
      work_order_id: order.id,
      item_name: matForm.item_name.trim(),
      quantity: parseFloat(matForm.quantity) || 1,
      unit_cost: parseFloat(matForm.unit_cost) || 0,
      billable_price: parseFloat(matForm.billable_price) || 0,
      taxable: Boolean(matForm.taxable),
    };
    const { data, error } = await supabase.from('work_order_materials').insert(row).select('*').single();
    if (!error && data) {
      setMaterials((prev) => [...prev, data]);
    } else {
      const localRow = { id: crypto.randomUUID(), ...row };
      const next = [...materials, localRow];
      setMaterials(next);
      localStorage.setItem(`${storageKey}_materials`, JSON.stringify(next));
    }
    setMatForm({ item_name: '', quantity: '1', unit_cost: '', billable_price: '', taxable: true });
    toast.success('Material added.');
  }

  async function handleDeleteMaterial(id) {
    await supabase.from('work_order_materials').delete().eq('id', id);
    const next = materials.filter((m) => m.id !== id);
    setMaterials(next);
    localStorage.setItem(`${storageKey}_materials`, JSON.stringify(next));
  }

  function persistChecklist(next) {
    setChecklist(next);
    localStorage.setItem(`${storageKey}_checklist`, JSON.stringify(next));
    supabase
      .from('work_orders')
      .update({ checklist: next })
      .eq('id', order.id)
      .then(({ error }) => {
        if (error) console.warn('work_orders checklist save warning:', error.message);
      });
  }

  function handleAddCheckItem(e) {
    e.preventDefault();
    if (!newCheckItem.trim()) return;
    persistChecklist([...checklist, { id: crypto.randomUUID(), text: newCheckItem.trim(), done: false }]);
    setNewCheckItem('');
  }

  function handleToggleCheck(id) {
    persistChecklist(checklist.map((item) => (item.id === id ? { ...item, done: !item.done } : item)));
  }

  function handleCaptureSignoff() {
    if (!signoffName.trim()) {
      toast.error('Enter customer name for sign-off.');
      return;
    }
    const ts = new Date().toISOString();
    setSignedOffAt(ts);
    localStorage.setItem(`${storageKey}_signoff_name`, signoffName.trim());
    localStorage.setItem(`${storageKey}_signed_off_at`, ts);
    onUpdateField(order.id, { signoff_name: signoffName.trim(), signed_off_at: ts });
    toast.success('Customer sign-off recorded.');
  }

  async function handlePhotoUpload(e, stage) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const sanitizedFile = await sanitizeAndWatermarkImage(file, {
        mode: 'admin_proof_of_work',
        employeeId: currentAdmin?.employee_id || 'STAFF',
      });
      const ext = sanitizedFile.name.split('.').pop() || 'jpg';
      const path = `work-orders/${order.id}/${stage}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('property-records')
        .upload(path, sanitizedFile, { contentType: resolveUploadContentType(sanitizedFile) });
      if (upErr) throw upErr;

      const url = await resolveSignedUrl(path, 'property-records', 600, order.customer_id || null);

      // Link to property's Vault service log by resolving the matching customer_properties.id
      let linkedToVault = false;
      if (order.property_id) {
        let portalPropId = null;
        const { data: directPortal } = await supabase
          .from('customer_properties')
          .select('id')
          .eq('id', order.property_id)
          .maybeSingle();

        if (directPortal?.id) {
          portalPropId = directPortal.id;
        } else if (order.customer_id) {
          const [{ data: custRow }, { data: crmProp }] = await Promise.all([
            supabase.from('customers').select('*').eq('id', order.customer_id).maybeSingle(),
            supabase.from('properties').select('*').eq('id', order.property_id).maybeSingle(),
          ]);
          if (custRow && crmProp) {
            const resolved = await resolvePortalPropertyIdForCrmProperty(custRow, crmProp);
            portalPropId = resolved?.portalPropId || null;
          }
        }

        if (portalPropId) {
          const { data: rec, error: recErr } = await supabase
            .from('property_records')
            .insert({
              property_id: portalPropId,
              service_type: 'Repair',
              service_date: getEasternDateISO(),
              description: `${order.title} (${stage.toUpperCase()} photo)`,
              performed_by: order.assigned_technician || 'Nailed It Property Solutions',
              verified: true,
            })
            .select('id')
            .maybeSingle();

          if (recErr) {
            console.error('WorkOrderFieldSheet property_records insert error:', recErr);
          } else if (rec?.id) {
            const { error: attErr } = await supabase.from('record_attachments').insert({
              record_id: rec.id,
              file_path: path,
              file_type: resolveUploadContentType(sanitizedFile),
              label: `${stage.toUpperCase()} - ${order.title}`,
            });
            if (attErr) {
              console.error('WorkOrderFieldSheet record_attachments insert error:', attErr);
            } else {
              linkedToVault = true;
            }
          }
        }
      }

      const nextPhotos = [...photos, { id: crypto.randomUUID(), stage, storagePath: path, name: sanitizedFile.name || file.name }];
      setPhotos(nextPhotos);
      if (url) {
        setPhotoSignedUrls((prev) => ({ ...prev, [path]: url }));
      }
      localStorage.setItem(`${storageKey}_photos`, JSON.stringify(nextPhotos));
      toast.success(
        linkedToVault
          ? `${stage.toUpperCase()} photo uploaded and linked to Vault.`
          : `${stage.toUpperCase()} photo uploaded (no linked client Vault property yet).`
      );
    } catch (err) {
      toast.error(err.message || 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleGenerateInvoice() {
    if (!order.customer_id) {
      toast.error('Work order must be linked to a customer.');
      return;
    }
    setGeneratingInvoice(true);
    try {
      const { data: cust } = await supabase
        .from('customers')
        .select('*')
        .eq('id', order.customer_id)
        .maybeSingle();

      const rateInfo = getEffectiveHourlyRate(cust, STANDARD_HOURLY_RATE);
      const hours = Number(order.actual_hours ?? order.estimated_hours ?? 0);
      const laborRateCents = Math.round(rateInfo.rate * 100);
      const laborAmountCents = hours > 0
        ? Math.round(hours * laborRateCents)
        : Math.round(Number(order.estimated_cost) || 0);

      const lineItems = [];
      let subtotalCents = 0;
      if (laborAmountCents > 0) {
        subtotalCents += laborAmountCents;
        lineItems.push({
          category: 'labor',
          description: `${order.title}${hours > 0 ? ` (${hours} hrs @ $${rateInfo.rate.toFixed(2)}/hr)` : ''}`,
          quantity: hours > 0 ? hours : 1,
          unit_price: hours > 0 ? Number((laborRateCents / 100).toFixed(2)) : Number((laborAmountCents / 100).toFixed(2)),
          line_total: Number((laborAmountCents / 100).toFixed(2)),
        });
      }

      let taxableMaterialsCents = 0;
      materials.forEach((m) => {
        const qty = Number(m.quantity) || 1;
        const unitPriceCents = Math.round((Number(m.billable_price) || 0) * 100);
        const lineTotalCents = Math.round(qty * unitPriceCents);
        subtotalCents += lineTotalCents;
        if (m.taxable) taxableMaterialsCents += lineTotalCents;
        lineItems.push({
          category: 'materials',
          description: m.item_name,
          quantity: qty,
          unit_price: Number((unitPriceCents / 100).toFixed(2)),
          line_total: Number((lineTotalCents / 100).toFixed(2)),
        });
      });

      if (lineItems.length === 0) {
        toast.error('Add actual/estimated hours or materials before generating an invoice.');
        setGeneratingInvoice(false);
        return;
      }

      const taxCents = Math.round(taxableMaterialsCents * FLOYD_COUNTY_TAX_RATE);
      const totalDueCents = subtotalCents + taxCents;

      const subtotal = Number((subtotalCents / 100).toFixed(2));
      const taxAmount = Number((taxCents / 100).toFixed(2));
      const totalAmount = Number((totalDueCents / 100).toFixed(2));

      const invNum = generateInvoiceNumber();
      const invoiceNotes = rateInfo.isGrandfathered
        ? `Generated from Work Order: ${order.title} (Grandfathered rate $${rateInfo.rate.toFixed(2)}/hr applied — tier discount not stacked)`
        : `Generated from Work Order: ${order.title}`;
      const { data: inv, error: invErr } = await supabase
        .from('invoices')
        .insert({
          invoice_number: invNum,
          customer_id: order.customer_id,
          account_number: cust?.account_number || 'NIPS-ACCT-PENDING',
          property_id: order.property_id || null,
          status: 'sent',
          issue_date: getEasternDateISO(),
          subtotal,
          tax_amount: taxAmount,
          credit_applied: 0,
          total_due: totalAmount,
          notes: invoiceNotes,
        })
        .select('*')
        .single();

      if (invErr) throw invErr;

      await supabase.from('invoice_line_items').insert(
        lineItems.map((l) => ({ ...l, invoice_id: inv.id }))
      );

      if (inv.property_id && cust) {
        const { data: propRow } = await supabase
          .from('properties')
          .select('*')
          .eq('id', inv.property_id)
          .maybeSingle();
        await syncInvoiceToVerifiedHistory({
          customer: { ...cust, id: order.customer_id },
          property: propRow,
          invoice: inv,
          lineItems,
        });
      }

      toast.success(`Invoice ${invNum} created ($${totalAmount.toFixed(2)} incl. $${taxAmount.toFixed(2)} GA sales tax).`);
    } catch (err) {
      toast.error(err.message || 'Failed to generate invoice.');
    } finally {
      setGeneratingInvoice(false);
    }
  }

  async function handleDeductLaborHours() {
    const hrs = Number(order.actual_hours ?? order.estimated_hours ?? 0);
    if (!order.customer_id || hrs <= 0) {
      toast.error('Set Actual Hours (or Estimated Hours) > 0 to deduct from Labor Hours.');
      return;
    }
    setDeductingHours(true);
    try {
      const [{ data: latest }, { data: cust }] = await Promise.all([
        supabase
          .from('labor_hour_transactions')
          .select('running_balance')
          .eq('customer_id', order.customer_id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from('customers').select('account_number').eq('id', order.customer_id).maybeSingle(),
      ]);

      const prevBalance = Number(latest?.running_balance || 0);
      const nextBalance = Number((prevBalance - hrs).toFixed(2));

      const { error } = await supabase.from('labor_hour_transactions').insert({
        customer_id: order.customer_id,
        account_number: cust?.account_number || 'NIPS-ACCT-PENDING',
        transaction_type: 'work_order_usage',
        hours_delta: -hrs,
        cost_amount: 0,
        running_balance: nextBalance,
        work_order_id: order.id,
        description: `Work Order Usage: ${order.title}`,
      });
      if (error) throw error;
      toast.success(`Deducted -${hrs.toFixed(2)} hrs from client ledger (New balance: ${nextBalance.toFixed(2)} hrs).`);
    } catch (err) {
      toast.error(err.message || 'Failed to deduct labor hours.');
    } finally {
      setDeductingHours(false);
    }
  }

  return (
    <div style={{ marginTop: '24px', borderTop: '1px solid var(--admin-border)', paddingTop: '20px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Parts & Materials */}
      <div>
        <h3 style={{ fontSize: '0.95rem', margin: '0 0 10px 0' }}>Parts &amp; Materials</h3>
        {materials.length > 0 && (
          <div style={{ overflowX: 'auto', marginBottom: '10px' }}>
            <table className="admin-table" style={{ fontSize: '0.78rem' }}>
              <thead><tr><th>Item</th><th>Qty</th><th>Unit Cost</th><th>Billable</th><th>Taxable</th><th></th></tr></thead>
              <tbody>
                {materials.map((m) => (
                  <tr key={m.id}>
                    <td>{m.item_name}</td>
                    <td>{m.quantity}</td>
                    <td>${Number(m.unit_cost || 0).toFixed(2)}</td>
                    <td>${Number(m.billable_price || 0).toFixed(2)}</td>
                    <td>{m.taxable ? 'Yes (7%)' : 'No'}</td>
                    <td><button type="button" className="btn-sm btn-sm--danger" onClick={() => handleDeleteMaterial(m.id)}><Trash2 size={12} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <form onSubmit={handleAddMaterial} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input placeholder="Item name" value={matForm.item_name} onChange={(e) => setMatForm({ ...matForm, item_name: e.target.value })} style={{ flex: '2 1 150px', padding: '6px 8px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.78rem' }} />
          <input type="number" step="0.1" placeholder="Qty" value={matForm.quantity} onChange={(e) => setMatForm({ ...matForm, quantity: e.target.value })} style={{ width: '65px', padding: '6px 8px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.78rem' }} />
          <input type="number" step="0.01" placeholder="Unit $" value={matForm.unit_cost} onChange={(e) => setMatForm({ ...matForm, unit_cost: e.target.value })} style={{ width: '80px', padding: '6px 8px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.78rem' }} />
          <input type="number" step="0.01" placeholder="Bill $" value={matForm.billable_price} onChange={(e) => setMatForm({ ...matForm, billable_price: e.target.value })} style={{ width: '80px', padding: '6px 8px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.78rem' }} />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem' }}>
            <input type="checkbox" checked={matForm.taxable} onChange={(e) => setMatForm({ ...matForm, taxable: e.target.checked })} /> Taxable
          </label>
          <button type="submit" className="btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Plus size={12} /> Add</button>
        </form>
      </div>

      {/* Photos + Checklist + Sign-off */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
        <div style={{ background: 'var(--admin-bg)', padding: '12px', borderRadius: '6px', border: '1px solid var(--admin-border)' }}>
          <h4 style={{ margin: '0 0 8px 0', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Upload size={14} /> Before / After Photos (Vault Sync)
          </h4>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
            <label className="btn-sm" style={{ cursor: 'pointer' }}>
              {uploadingPhoto ? 'Uploading...' : '+ Before Photo'}
              <input type="file" accept="image/*" hidden disabled={uploadingPhoto} onChange={(e) => handlePhotoUpload(e, 'before')} />
            </label>
            <label className="btn-sm" style={{ cursor: 'pointer' }}>
              {uploadingPhoto ? 'Uploading...' : '+ After Photo'}
              <input type="file" accept="image/*" hidden disabled={uploadingPhoto} onChange={(e) => handlePhotoUpload(e, 'after')} />
            </label>
          </div>
          {photos.length > 0 && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {photos.map((p) => {
                const href = (p.storagePath && photoSignedUrls[p.storagePath]) || p.url || '#';
                return (
                  <a
                    key={p.id}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => { if (href === '#') e.preventDefault(); }}
                    style={{ fontSize: '0.72rem', color: 'var(--admin-accent)' }}
                  >
                    [{p.stage.toUpperCase()}] {p.name}
                  </a>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ background: 'var(--admin-bg)', padding: '12px', borderRadius: '6px', border: '1px solid var(--admin-border)' }}>
          <h4 style={{ margin: '0 0 8px 0', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <CheckSquare size={14} /> Job Checklist
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
            {checklist.map((item) => (
              <label key={item.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={item.done} onChange={() => handleToggleCheck(item.id)} />
                <span style={{ textDecoration: item.done ? 'line-through' : 'none', opacity: item.done ? 0.6 : 1 }}>{item.text}</span>
              </label>
            ))}
          </div>
          <form onSubmit={handleAddCheckItem} style={{ display: 'flex', gap: '6px' }}>
            <input placeholder="Add checklist item..." value={newCheckItem} onChange={(e) => setNewCheckItem(e.target.value)} style={{ flex: 1, padding: '5px 8px', background: 'var(--admin-panel)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.76rem' }} />
            <button type="submit" className="btn-sm">Add</button>
          </form>
        </div>

        <div style={{ background: 'var(--admin-bg)', padding: '12px', borderRadius: '6px', border: '1px solid var(--admin-border)' }}>
          <h4 style={{ margin: '0 0 8px 0', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <PenTool size={14} /> Customer Sign-Off
          </h4>
          <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
            <input placeholder="Customer full name" value={signoffName} onChange={(e) => setSignoffName(e.target.value)} style={{ flex: 1, padding: '5px 8px', background: 'var(--admin-panel)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.76rem' }} />
            <button type="button" className="btn-sm" onClick={handleCaptureSignoff}>Capture</button>
          </div>
          {signedOffAt && (
            <p style={{ margin: 0, fontSize: '0.72rem', color: '#4caf50' }}>
              Signed by {signoffName} · {new Date(signedOffAt).toLocaleString()}
            </p>
          )}
        </div>
      </div>

      {/* Completion CTAs */}
      <div className="no-print" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'flex-end', paddingTop: '8px', borderTop: '1px solid var(--admin-border)' }}>
        <button
          type="button"
          className="btn-sm"
          onClick={() => {
            setIsPrinting(true);
            triggerPortalPrint(() => setIsPrinting(false));
          }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px' }}
        >
          <Printer size={14} />
          <span>Print Field Sheet</span>
        </button>
        <button
          type="button"
          className="btn-sm"
          disabled={deductingHours}
          onClick={handleDeductLaborHours}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px' }}
        >
          <Clock size={14} />
          <span>{deductingHours ? 'Deducting...' : 'Deduct from Labor Hours'}</span>
        </button>
        <button
          type="button"
          className="cta-button"
          disabled={generatingInvoice}
          onClick={handleGenerateInvoice}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', fontSize: '0.8rem' }}
        >
          <FileText size={14} />
          <span>{generatingInvoice ? 'Generating...' : 'Generate Invoice'}</span>
        </button>
      </div>

      {isPrinting && (
        <PrintPortal>
          <div style={{ background: '#ffffff', color: '#111111', padding: '8px', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #111111', paddingBottom: '10px', marginBottom: '14px' }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: '16px', textTransform: 'uppercase' }}>Nailed It Property Solutions</div>
                <div style={{ fontSize: '11px', color: '#374151' }}>Work Order Field Sheet &middot; {businessAddress} &middot; {SITE_CONFIG.phoneDisplay}</div>
              </div>
              <div style={{ textAlign: 'right', fontSize: '11px' }}>
                <div style={{ fontWeight: 800, fontSize: '13px' }}>WORK ORDER #{order.id.slice(0, 8).toUpperCase()}</div>
                <div>Status: {(order.status || 'pending').toUpperCase()} &middot; Priority: {(order.priority || 'routine').toUpperCase()}</div>
              </div>
            </div>

            <div className="print-card" style={{ border: '1px solid #d1d5db', borderRadius: '4px', padding: '10px', marginBottom: '14px', fontSize: '12px' }}>
              <div style={{ fontWeight: 700, fontSize: '14px', marginBottom: '4px' }}>{order.title || 'Service Work Order'}</div>
              <div style={{ color: '#374151', marginBottom: '6px' }}>
                Client: {order.customers ? `${order.customers.first_name} ${order.customers.last_name}` : 'Client'}
                {order.properties?.address_line_1 ? ` · Property: ${order.properties.address_line_1}` : ''}
                {order.assigned_technician ? ` · Tech: ${order.assigned_technician}` : ''}
              </div>
              {order.description && <div style={{ whiteSpace: 'pre-wrap' }}>{order.description}</div>}
            </div>

            {materials.length > 0 && (
              <div style={{ marginBottom: '14px' }}>
                <h4 style={{ margin: '0 0 6px', fontSize: '12px', textTransform: 'uppercase' }}>Materials &amp; Parts</h4>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                  <thead>
                    <tr style={{ borderBottom: '1.5px solid #111111', textAlign: 'left' }}>
                      <th style={{ padding: '5px 4px' }}>Item</th>
                      <th style={{ padding: '5px 4px', textAlign: 'right' }}>Qty</th>
                      <th style={{ padding: '5px 4px', textAlign: 'right' }}>Unit Price</th>
                      <th style={{ padding: '5px 4px', textAlign: 'right' }}>Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {materials.map((m) => (
                      <tr key={m.id} style={{ borderBottom: '1px solid #d1d5db' }}>
                        <td style={{ padding: '5px 4px' }}>{m.item_name}</td>
                        <td style={{ padding: '5px 4px', textAlign: 'right' }}>{m.quantity}</td>
                        <td style={{ padding: '5px 4px', textAlign: 'right' }}>${Number(m.billable_price || 0).toFixed(2)}</td>
                        <td style={{ padding: '5px 4px', textAlign: 'right' }}>${((Number(m.quantity) || 1) * (Number(m.billable_price) || 0)).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {checklist.length > 0 && (
              <div className="print-card" style={{ marginBottom: '14px' }}>
                <h4 style={{ margin: '0 0 6px', fontSize: '12px', textTransform: 'uppercase' }}>Field Checklist</h4>
                <div style={{ display: 'grid', gap: '4px', fontSize: '11.5px' }}>
                  {checklist.map((item) => (
                    <div key={item.id}>[{item.done ? 'X' : ' '}] {item.text}</div>
                  ))}
                </div>
              </div>
            )}

            <div className="signature-block" style={{ borderTop: '1.5px solid #111111', paddingTop: '10px', marginTop: '16px', display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' }}>
              <div>
                <strong>Customer Sign-Off:</strong> {signoffName || '___________________________'}
              </div>
              <div>
                <strong>Date:</strong> {signedOffAt ? new Date(signedOffAt).toLocaleDateString() : '__________________'}
              </div>
            </div>
          </div>
        </PrintPortal>
      )}
    </div>
  );
}
