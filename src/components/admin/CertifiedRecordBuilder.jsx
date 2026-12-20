import { useState, useEffect, useCallback, useRef } from 'react';
import { Printer, Save, FileCheck2, Lock, Eye } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { resolveSignedUrl, resolveSignedUrlsBatch } from '../../lib/storageUrls';
import { getEasternDateISO } from '../../utils/date';
import { PrintPortal } from '../print/PrintPortal';
import { OfficialCertifiedRecordSheet } from '../print/OfficialCertifiedRecordSheet';
import { triggerPortalPrint } from '../../utils/print';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';
import { getTierMeta, normalizeTier } from '../../utils/tier';

function generateRecordId() {
  const ymd = getEasternDateISO().replace(/-/g, '');
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `NIPS-REC-${ymd}-${rand}`;
}

export function CertifiedRecordBuilder({
  selectedCustomerId,
  selectedPropertyId,
  onRecordSaved,
}) {
  const [loading, setLoading] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [inspectorSummary, setInspectorSummary] = useState('');
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [snapshotMsg, setSnapshotMsg] = useState('');
  const [showGuides, setShowGuides] = useState(true);
  const [recordId] = useState(() => generateRecordId());
  const printAreaRef = useRef(null);

  // Editable recipient overrides (does not mutate DB)
  const [recipientName, setRecipientName] = useState('');
  const [mailingStreet, setMailingStreet] = useState('');
  const [mailingCityStateZip, setMailingCityStateZip] = useState('');

  const [sections, setSections] = useState({
    accountSummary: true,
    billingSummary: false,
    assetsRegistry: true,
    serviceHistory: true,
    servicePhotos: true,
    privateAccessNotes: false,
  });

  const [bundle, setBundle] = useState({
    profile: null,
    crmCustomer: null,
    subscriptions: [],
    laborBlocks: [],
    invoices: [],
    properties: [],
    assets: [],
    equipment: [],
    workOrders: [],
    records: [],
    photos: [],
  });

  const loadRecordData = useCallback(async () => {
    if (!selectedCustomerId) return;
    setLoading(true);
    setSnapshotMsg('');

    try {
      let { data: crmCustomer } = await supabase
        .from('customers')
        .select('*')
        .eq('id', selectedCustomerId)
        .maybeSingle();

      let profile = null;
      if (crmCustomer?.email) {
        const { data: profMatch } = await supabase
          .from('customer_profiles')
          .select('*')
          .ilike('email', crmCustomer.email)
          .maybeSingle();
        profile = profMatch || null;
      } else {
        const { data: profById } = await supabase
          .from('customer_profiles')
          .select('*')
          .eq('id', selectedCustomerId)
          .maybeSingle();
        profile = profById || null;
        if (profile?.email) {
          const { data: crmMatch } = await supabase
            .from('customers')
            .select('*')
            .ilike('email', profile.email)
            .maybeSingle();
          crmCustomer = crmMatch || null;
        }
      }

      const portalCustomerId = profile?.id || selectedCustomerId;
      const [
        { data: subs },
        { data: blocks },
        { data: invoices },
        { data: portalProps },
      ] = await Promise.all([
        supabase.from('customer_subscriptions').select('*, subscription_tiers(*)').eq('customer_id', portalCustomerId).order('created_at', { ascending: false }),
        supabase.from('labor_block_purchases').select('*').eq('customer_id', portalCustomerId).order('created_at', { ascending: false }),
        supabase.from('billing_invoices').select('*').eq('customer_id', portalCustomerId).order('billed_at', { ascending: false }),
        supabase.from('customer_properties').select('*').eq('customer_id', portalCustomerId).order('created_at', { ascending: true }),
      ]);

      let crmProps = [];
      let crmAssets = [];
      let crmOrders = [];
      if (crmCustomer?.id) {
        const [{ data: pData }, { data: aData }, { data: woData }] = await Promise.all([
          supabase.from('properties').select('*').eq('owner_id', crmCustomer.id),
          supabase.from('assets').select('*, properties!inner(owner_id, address_line_1)').eq('properties.owner_id', crmCustomer.id),
          supabase.from('work_orders').select('*, properties(address_line_1, zone)').eq('customer_id', crmCustomer.id).eq('status', 'completed').order('created_at', { ascending: true }),
        ]);
        crmProps = pData || [];
        crmAssets = aData || [];
        crmOrders = woData || [];
      }

      const targetPropIds = selectedPropertyId
        ? [selectedPropertyId]
        : (portalProps || []).map((p) => p.id);

      let portalRecords = [];
      let portalEquipment = [];
      if (targetPropIds.length > 0) {
        const [{ data: recData }, { data: eqData }] = await Promise.all([
          supabase.from('property_records').select('*, customer_properties(address_line1, city)').in('property_id', targetPropIds).order('service_date', { ascending: true }),
          supabase.from('property_equipment').select('*').in('property_id', targetPropIds).order('equipment_type', { ascending: true }),
        ]);
        portalRecords = recData || [];
        portalEquipment = eqData || [];
      }

      const rawPaths = [];
      [...portalRecords, ...crmOrders].forEach((entry) => {
        if (Array.isArray(entry.photos)) rawPaths.push(...entry.photos);
        if (Array.isArray(entry.attachments)) rawPaths.push(...entry.attachments);
        if (typeof entry.photo_url === 'string' && entry.photo_url) rawPaths.push(entry.photo_url);
      });
      const storagePaths = Array.from(new Set(rawPaths.filter((p) => typeof p === 'string' && !p.startsWith('http'))));
      const directUrls = rawPaths.filter((p) => typeof p === 'string' && p.startsWith('http')).map((url) => ({ path: url, url }));

      let signedPhotos = [...directUrls];
      if (storagePaths.length > 0) {
        const primaryMap = await resolveSignedUrlsBatch(storagePaths, 'property-records', selectedCustomerId || null);
        for (const p of storagePaths) {
          const url = primaryMap[p] || (await resolveSignedUrl(p, 'nyp-attachments', 600, selectedCustomerId || null));
          if (url) signedPhotos.push({ path: p, url });
        }
      }

      const combinedProps = selectedPropertyId
        ? (portalProps || []).filter((p) => p.id === selectedPropertyId)
        : [...(portalProps || []), ...crmProps];

      // Pre-populate recipient name and mailing address
      const fullName =
        [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') ||
        [crmCustomer?.first_name, crmCustomer?.last_name].filter(Boolean).join(' ') ||
        profile?.email ||
        'Valued Client';
      const primaryProp = combinedProps[0];
      const defaultStreet = crmCustomer?.mailing_address || primaryProp?.address_line1 || primaryProp?.address_line_1 || '';
      const defaultCsz = crmCustomer?.mailing_address
        ? `${crmCustomer.mailing_city || 'Rome'}, ${crmCustomer.mailing_state || 'GA'} ${crmCustomer.mailing_zip || ''}`.trim()
        : primaryProp
          ? `${primaryProp.city || 'Rome'}, ${primaryProp.state || 'GA'} ${primaryProp.zip_code || primaryProp.zip || ''}`.trim()
          : 'Rome, GA';

      setRecipientName(fullName);
      setMailingStreet(defaultStreet);
      setMailingCityStateZip(defaultCsz);

      setBundle({
        profile,
        crmCustomer,
        subscriptions: subs || [],
        laborBlocks: blocks || [],
        invoices: invoices || [],
        properties: combinedProps,
        assets: crmAssets,
        equipment: portalEquipment,
        workOrders: crmOrders,
        records: portalRecords,
        photos: signedPhotos,
      });
    } finally {
      setLoading(false);
    }
  }, [selectedCustomerId, selectedPropertyId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadRecordData();
    });
    return () => { active = false; };
  }, [loadRecordData]);

  const inDateRange = (dateStr) => {
    if (!dateStr) return true;
    const d = dateStr.slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };

  const filteredInvoices = bundle.invoices.filter((inv) => inDateRange(inv.billed_at));
  const filteredRecords = bundle.records.filter((r) => inDateRange(r.service_date));
  const filteredWorkOrders = bundle.workOrders.filter((w) => inDateRange(w.scheduled_date || w.created_at));

  const combinedServiceRows = [
    ...filteredRecords.map((r) => ({
      id: `rec-${r.id}`,
      date: r.service_date,
      category: r.service_type,
      description: r.description,
      tech: r.performed_by || 'Nailed It Property Solutions',
      amountCents: r.cost || 0,
    })),
    ...filteredWorkOrders.map((wo) => ({
      id: `wo-${wo.id}`,
      date: wo.scheduled_date || wo.created_at,
      category: wo.title,
      description: wo.description,
      tech: wo.assigned_technician || 'Charles Willis',
      amountCents: wo.estimated_cost || 0,
    })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));

  const totalEntriesCount = combinedServiceRows.length;
  const entriesLabel = `${totalEntriesCount} verified service ${totalEntriesCount === 1 ? 'entry' : 'entries'}`;

  const totalPaidCents = filteredInvoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + (i.amount_cents || 0), 0)
    + bundle.laborBlocks.reduce((sum, b) => sum + (b.amount_cents || 0), 0);

  const activeSub = bundle.subscriptions.find((s) => s.status === 'active') || bundle.subscriptions[0];
  const crmTierLabel =
    bundle.crmCustomer?.subscription_tier && normalizeTier(bundle.crmCustomer.subscription_tier) !== 'none'
      ? getTierMeta(bundle.crmCustomer.subscription_tier).shortLabel
      : null;
  const planLabel = activeSub?.subscription_tiers?.name || activeSub?.tier_id || crmTierLabel || 'Standard Account';

  const [isPrinting, setIsPrinting] = useState(false);
  const businessAddress = useBusinessAddress();

  async function handlePrintPdf() {
    setIsPrinting(true);
    await triggerPortalPrint(() => setIsPrinting(false));
  }

  async function handleSaveSnapshot() {
    const rawPropId = selectedPropertyId || bundle.properties[0]?.id;
    if (!rawPropId) {
      setSnapshotMsg('Select a property first to save a Vault snapshot.');
      return;
    }
    setSavingSnapshot(true);
    setSnapshotMsg('');

    let targetPropId = rawPropId;
    const { data: existingPortalProp } = await supabase
      .from('customer_properties')
      .select('id')
      .eq('id', rawPropId)
      .maybeSingle();

    if (!existingPortalProp) {
      const portalProfileId = bundle.profile?.id;
      if (!portalProfileId) {
        setSnapshotMsg('Client has no linked portal profile yet; Vault snapshots require a registered client account.');
        setSavingSnapshot(false);
        return;
      }
      const { data: crmProp } = await supabase
        .from('properties')
        .select('*')
        .eq('id', rawPropId)
        .maybeSingle();
      if (!crmProp) {
        setSnapshotMsg('Could not resolve property for Vault snapshot.');
        setSavingSnapshot(false);
        return;
      }
      const { data: addrMatch } = await supabase
        .from('customer_properties')
        .select('id')
        .eq('customer_id', portalProfileId)
        .ilike('address_line1', (crmProp.address_line_1 || '').trim())
        .limit(1)
        .maybeSingle();

      if (addrMatch?.id) {
        targetPropId = addrMatch.id;
      } else {
        const { data: createdPortalProp, error: createPropErr } = await supabase
          .from('customer_properties')
          .insert({
            customer_id: portalProfileId,
            label: crmProp.zone ? `${crmProp.zone} Property` : 'Primary',
            address_line1: crmProp.address_line_1,
            address_line2: crmProp.address_line_2 || null,
            city: crmProp.city || 'Rome',
            state: crmProp.state || 'GA',
            zip: crmProp.zip_code || '30161',
            area: crmProp.zone || null,
            notes: crmProp.notes || null,
          })
          .select('id')
          .single();

        if (createPropErr || !createdPortalProp?.id) {
          setSnapshotMsg(`Could not link portal property: ${createPropErr?.message || 'Unknown error'}`);
          setSavingSnapshot(false);
          return;
        }
        targetPropId = createdPortalProp.id;
      }
    }

    const { error } = await supabase.from('property_records').insert({
      property_id: targetPropId,
      service_type: 'Certified Dossier',
      service_date: getEasternDateISO(),
      description: `Official Certified Property Record (${recordId}) generated. ${entriesLabel}.${inspectorSummary ? ` Inspector Note: ${inspectorSummary}` : ''}`,
      performed_by: 'Nailed It Property Solutions',
      verified: true,
    });
    if (error) {
      setSnapshotMsg(`Could not save snapshot: ${error.message}`);
    } else {
      setSnapshotMsg('Snapshot saved to Client Vault!');
      onRecordSaved?.();
    }
    setSavingSnapshot(false);
  }

  if (!selectedCustomerId) {
    return (
      <div style={{ padding: '24px', border: '1px solid var(--admin-border)', borderRadius: '6px', background: 'var(--admin-panel)' }}>
        <p className="empty-state" style={{ margin: 0 }}>
          Select a customer above to build, preview, and print their official Certified Property Record trifold mailer.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ height: '90px', borderRadius: '6px', background: 'rgba(255,255,255,0.05)' }} />
        <div style={{ height: '320px', borderRadius: '6px', background: 'rgba(255,255,255,0.05)' }} />
      </div>
    );
  }

  const primaryProperty = bundle.properties[0];
  const propertyDisplayAddress = primaryProperty
    ? `${primaryProperty.address_line1 || primaryProperty.address_line_1 || ''}, ${primaryProperty.city || 'Rome'}, ${primaryProperty.state || 'GA'} ${primaryProperty.zip_code || ''}`.trim()
    : 'All Properties on Account';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
      {/* Builder Controls (Hidden when printing) */}
      <div className="no-print" style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <FileCheck2 size={18} color="var(--admin-accent)" />
            <span>Official Trifold Mailer Builder (#10 Window Envelope)</span>
          </h3>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className={showGuides ? 'cta-button' : 'btn-sm'}
              onClick={() => setShowGuides(!showGuides)}
              style={{ padding: '7px 12px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <Eye size={13} />
              <span>{showGuides ? 'Hide #10 Window & Fold Guides' : 'Show #10 Window & Fold Guides'}</span>
            </button>
            <button type="button" className="btn-sm" onClick={handleSaveSnapshot} disabled={savingSnapshot} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Save size={14} />
              <span>{savingSnapshot ? 'Saving...' : 'Save Snapshot to Client Vault'}</span>
            </button>
            <button type="button" className="cta-button" onClick={handlePrintPdf} style={{ padding: '8px 16px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Printer size={14} />
              <span>Print Official Record</span>
            </button>
          </div>
        </div>

        {snapshotMsg && (
          <div style={{ fontSize: '0.82rem', color: snapshotMsg.includes('Could not') ? '#f87171' : '#10b981', fontWeight: 600 }}>
            {snapshotMsg}
          </div>
        )}

        {/* Recipient Mailing Override + Date Range */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>Recipient Name (Override)</label>
            <input type="text" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>Mailing Street Address</label>
            <input type="text" value={mailingStreet} onChange={(e) => setMailingStreet(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>City, State ZIP</label>
            <input type="text" value={mailingCityStateZip} onChange={(e) => setMailingCityStateZip(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>From Date</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>To Date</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
        </div>

        {/* Section & Privacy Checklist */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
          {[
            { key: 'accountSummary', label: 'Property & Certification Summary' },
            { key: 'serviceHistory', label: 'Verified Service & Work Order History' },
            { key: 'assetsRegistry', label: 'Registered Property Assets & Warranties' },
            { key: 'billingSummary', label: 'Billing & Payment Summary' },
            { key: 'servicePhotos', label: 'Before / After Service Photos' },
            { key: 'privateAccessNotes', label: 'Include Private Access / Gate Codes & Admin Notes', privateFlag: true },
          ].map((item) => (
            <label key={item.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer', color: item.privateFlag ? '#fbbf24' : 'var(--admin-text)' }}>
              <input
                type="checkbox"
                checked={sections[item.key]}
                onChange={(e) => setSections({ ...sections, [item.key]: e.target.checked })}
                style={{ margin: 0, width: '15px', height: '15px' }}
              />
              {item.privateFlag && <Lock size={12} />}
              <span>{item.label}</span>
            </label>
          ))}
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>
            Official Certification / Inspector Summary (Optional)
          </label>
          <textarea
            rows={2}
            value={inspectorSummary}
            onChange={(e) => setInspectorSummary(e.target.value)}
            placeholder="Add a custom closing note for the homeowner, buyer, or realtor..."
            style={{ width: '100%', padding: '8px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.84rem' }}
          />
        </div>
      </div>

      {/* PRINTABLE US LETTER TRIFOLD MAILER PREVIEW */}
      {(() => {
        const trifoldSheet = (
          <OfficialCertifiedRecordSheet
            ref={printAreaRef}
            showGuides={showGuides}
            businessAddress={businessAddress}
            recordId={recordId}
            issueDate={new Date().toLocaleDateString()}
            recipientName={recipientName}
            mailingStreet={mailingStreet}
            mailingCityStateZip={mailingCityStateZip}
            propertyDisplayAddress={propertyDisplayAddress}
            planLabel={planLabel}
            entriesLabel={entriesLabel}
            gateCode={primaryProperty?.gate_code}
            serviceRows={combinedServiceRows}
            assets={bundle.assets}
            equipment={bundle.equipment}
            photos={bundle.photos}
            totalPaidCents={totalPaidCents}
            activeSubStatus={activeSub?.status || 'N/A'}
            privateAdminNotes={bundle.crmCustomer?.notes || ''}
            inspectorSummary={inspectorSummary}
            sections={sections}
          />
        );

        return (
          <>
            <div style={{ overflowX: 'auto', paddingBottom: '12px' }}>
              {trifoldSheet}
            </div>
            {isPrinting && <PrintPortal>{trifoldSheet}</PrintPortal>}
          </>
        );
      })()}
    </div>
  );
}
