import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  MapPin,
  Plus,
  Printer,
  Pencil,
  Users,
  Phone,
  Mail,
  MessageSquare,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Key,
  Wrench,
  FileText,
  Receipt,
  Cpu,
  Archive,
  X,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { resolveSignedUrlsBatch } from '../../lib/storageUrls';
import { formatPropertyAddress, isMultiUnitProperty } from '../../utils/propertyLabel';
import { resolvePropertyOccupancy } from '../../utils/clientPortalSync';
import { getEasternDateISO } from '../../utils/date';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';
import { OfficialCertifiedRecordSheet } from '../print/OfficialCertifiedRecordSheet';
import { PrintPortal } from '../print/PrintPortal';
import { triggerPortalPrint } from '../../utils/print';

const EMPTY_TENANT = {
  full_name: '',
  phone: '',
  email: '',
  preferred_contact_method: 'phone',
  occupancy_status: 'occupied',
  lease_start: '',
  lease_end: '',
  allow_direct_maintenance_contact: true,
  entry_notice_hours: '24',
  access_notes: '',
};

const HISTORY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'vault', label: 'Vault Records' },
  { id: 'requests', label: 'Service Requests' },
  { id: 'invoices', label: 'Invoices' },
  { id: 'equipment', label: 'Equipment' },
];

export function PropertyProfileView({
  propertyId,
  properties = [],
  userId,
  profile,
  onRequestRepairForProperty,
  onRefreshDashboard,
}) {
  const businessAddress = useBusinessAddress();
  const [property, setProperty] = useState(() => properties.find((p) => p.id === propertyId) || null);
  const [loading, setLoading] = useState(true);

  const [tenants, setTenants] = useState([]);
  const [showArchivedTenants, setShowArchivedTenants] = useState(false);
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState(null);
  const [tenantForm, setTenantForm] = useState(EMPTY_TENANT);
  const [savingTenant, setSavingTenant] = useState(false);

  const [editSpecsOpen, setEditSpecsOpen] = useState(false);
  const [savingSpecs, setSavingSpecs] = useState(false);
  const [specsForm, setSpecsForm] = useState({
    label: '',
    property_type: 'residential',
    area: '',
    year_built: '',
    square_footage: '',
    gate_code: '',
    water_shutoff: '',
    gas_shutoff: '',
    breaker_panel: '',
    pet_notes: '',
    notes: '',
  });

  const [vaultRecords, setVaultRecords] = useState([]);
  const [serviceRequests, setServiceRequests] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [signedUrls, setSignedUrls] = useState({});
  const [historyFilter, setHistoryFilter] = useState('all');

  const [showDossierModal, setShowDossierModal] = useState(false);
  const [isPrintingDossier, setIsPrintingDossier] = useState(false);

  const localMeta = (() => {
    try {
      const all = JSON.parse(localStorage.getItem(`nips_property_meta_${userId}`) || '{}');
      return all[propertyId] || {};
    } catch {
      return {};
    }
  })();

  const loadPropertyData = useCallback(async () => {
    if (!propertyId || !userId) return;
    setLoading(true);
    try {
      const [propRes, tenantRes, vaultRes, woRes, invRes, eqRes] = await Promise.all([
        supabase
          .from('customer_properties')
          .select('*')
          .eq('id', propertyId)
          .maybeSingle(),
        supabase
          .from('property_tenants')
          .select('*')
          .eq('property_id', propertyId)
          .order('is_active', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('property_records')
          .select('*, record_attachments(*)')
          .eq('property_id', propertyId)
          .order('service_date', { ascending: false }),
        supabase
          .from('work_orders')
          .select('id, title, status, priority, created_at, scheduled_date, completed_at')
          .eq('property_id', propertyId)
          .order('created_at', { ascending: false }),
        supabase
          .from('invoices')
          .select('id, invoice_number, status, issue_date, paid_at, total_due, payment_method, notes')
          .eq('property_id', propertyId)
          .order('issue_date', { ascending: false }),
        supabase
          .from('property_equipment')
          .select('*')
          .eq('property_id', propertyId)
          .order('equipment_type'),
      ]);

      if (propRes.data) {
        setProperty(propRes.data);
      } else {
        setProperty(properties.find((p) => p.id === propertyId) || null);
      }

      setTenants(tenantRes.error ? [] : tenantRes.data || []);
      const vRows = vaultRes.error ? [] : vaultRes.data || [];
      setVaultRecords(vRows);
      setServiceRequests(woRes.error ? [] : woRes.data || []);
      setInvoices(invRes.error ? [] : invRes.data || []);
      setEquipment(eqRes.error ? [] : eqRes.data || []);

      const allPaths = vRows.flatMap((r) =>
        (r.record_attachments || []).map((a) => a.file_path).filter(Boolean)
      );
      if (allPaths.length > 0) {
        const urlMap = await resolveSignedUrlsBatch(Array.from(new Set(allPaths)), 'property-records', userId);
        setSignedUrls(urlMap);
      } else {
        setSignedUrls({});
      }
    } catch (err) {
      console.error('Error loading property profile:', err);
      toast.error('Could not load complete property profile.');
    } finally {
      setLoading(false);
    }
  }, [propertyId, userId, properties]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadPropertyData();
    });
    return () => { active = false; };
  }, [loadPropertyData]);

  function openEditSpecs() {
    if (!property) return;
    setSpecsForm({
      label: property.label || '',
      property_type: property.property_type || 'residential',
      area: property.area || '',
      year_built: property.year_built ? String(property.year_built) : '',
      square_footage: property.square_footage ? String(property.square_footage) : '',
      gate_code: property.gate_code || localMeta.gate_code || '',
      water_shutoff: property.water_shutoff || localMeta.water_shutoff || '',
      gas_shutoff: property.gas_shutoff || '',
      breaker_panel: property.breaker_panel || localMeta.breaker_panel || '',
      pet_notes: property.pet_notes || localMeta.pet_notes || '',
      notes: property.notes || '',
    });
    setEditSpecsOpen(true);
  }

  async function saveSpecs(e) {
    e.preventDefault();
    if (!property) return;
    setSavingSpecs(true);
    try {
      const baseUpdate = {
        label: specsForm.label.trim() || property.label,
        property_type: specsForm.property_type || 'residential',
        area: specsForm.area.trim() || null,
        year_built: specsForm.year_built ? parseInt(specsForm.year_built, 10) : null,
        square_footage: specsForm.square_footage ? parseInt(specsForm.square_footage, 10) : null,
        notes: specsForm.notes.trim() || null,
        updated_at: new Date().toISOString(),
      };
      const extendedUpdate = {
        ...baseUpdate,
        gate_code: specsForm.gate_code.trim() || null,
        water_shutoff: specsForm.water_shutoff.trim() || null,
        gas_shutoff: specsForm.gas_shutoff.trim() || null,
        breaker_panel: specsForm.breaker_panel.trim() || null,
        pet_notes: specsForm.pet_notes.trim() || null,
      };

      let { error } = await supabase
        .from('customer_properties')
        .update(extendedUpdate)
        .eq('id', property.id)
        .eq('customer_id', userId);

      // Fallback if new access columns haven't been migrated yet
      if (error && error.message?.toLowerCase().includes('column')) {
        const retry = await supabase
          .from('customer_properties')
          .update(baseUpdate)
          .eq('id', property.id)
          .eq('customer_id', userId);
        error = retry.error;
      }

      if (error) throw error;

      // Keep localStorage meta synced for backwards compatibility
      try {
        const key = `nips_property_meta_${userId}`;
        const existing = JSON.parse(localStorage.getItem(key) || '{}');
        existing[property.id] = {
          ...(existing[property.id] || {}),
          gate_code: specsForm.gate_code.trim(),
          water_shutoff: specsForm.water_shutoff.trim(),
          breaker_panel: [specsForm.gas_shutoff.trim(), specsForm.breaker_panel.trim()].filter(Boolean).join(' • '),
          pet_notes: specsForm.pet_notes.trim(),
          year_built_sqft: [
            specsForm.year_built ? `Built ${specsForm.year_built}` : '',
            specsForm.square_footage ? `${Number(specsForm.square_footage).toLocaleString()} sq ft` : '',
          ].filter(Boolean).join(' • '),
        };
        localStorage.setItem(key, JSON.stringify(existing));
      } catch {
        // Ignore storage errors
      }

      toast.success('Property specs & access info updated.');
      setEditSpecsOpen(false);
      await loadPropertyData();
      onRefreshDashboard?.();
    } catch (err) {
      toast.error(err.message || 'Could not update property specs.');
    } finally {
      setSavingSpecs(false);
    }
  }

  function openAddTenant() {
    setEditingTenant(null);
    setTenantForm(EMPTY_TENANT);
    setTenantModalOpen(true);
  }

  function openEditTenant(t) {
    setEditingTenant(t);
    setTenantForm({
      full_name: t.full_name || '',
      phone: t.phone || '',
      email: t.email || '',
      preferred_contact_method: t.preferred_contact_method || 'phone',
      occupancy_status: t.occupancy_status || 'occupied',
      lease_start: t.lease_start ? String(t.lease_start).slice(0, 10) : '',
      lease_end: t.lease_end ? String(t.lease_end).slice(0, 10) : '',
      allow_direct_maintenance_contact: t.allow_direct_maintenance_contact !== false,
      entry_notice_hours: t.entry_notice_hours !== null && t.entry_notice_hours !== undefined ? String(t.entry_notice_hours) : '24',
      access_notes: t.access_notes || '',
    });
    setTenantModalOpen(true);
  }

  async function saveTenant(e) {
    e.preventDefault();
    if (!tenantForm.full_name.trim()) {
      toast.error('Please enter the tenant full name.');
      return;
    }
    setSavingTenant(true);
    try {
      const payload = {
        property_id: property.id,
        owner_id: userId,
        full_name: tenantForm.full_name.trim(),
        phone: tenantForm.phone.trim() || null,
        email: tenantForm.email.trim() || null,
        preferred_contact_method: tenantForm.preferred_contact_method || 'phone',
        occupancy_status: tenantForm.occupancy_status || 'occupied',
        lease_start: tenantForm.lease_start || null,
        lease_end: tenantForm.lease_end || null,
        allow_direct_maintenance_contact: Boolean(tenantForm.allow_direct_maintenance_contact),
        entry_notice_hours: tenantForm.entry_notice_hours !== '' ? parseInt(tenantForm.entry_notice_hours, 10) : 24,
        access_notes: tenantForm.access_notes.trim() || null,
      };

      if (editingTenant?.id) {
        const { error } = await supabase
          .from('property_tenants')
          .update(payload)
          .eq('id', editingTenant.id);
        if (error) throw error;
        toast.success('Tenant information updated.');
      } else {
        const { error } = await supabase
          .from('property_tenants')
          .insert({ ...payload, is_active: true });
        if (error) throw error;
        toast.success('Tenant added and shared with Nailed It dispatch.');
      }

      setTenantModalOpen(false);
      await loadPropertyData();
      onRefreshDashboard?.();
    } catch (err) {
      toast.error(err.message || 'Could not save tenant information.');
    } finally {
      setSavingTenant(false);
    }
  }

  async function toggleArchiveTenant(tenant) {
    const nextActive = !tenant.is_active;
    try {
      const { error } = await supabase
        .from('property_tenants')
        .update({
          is_active: nextActive,
          occupancy_status: nextActive ? (tenant.occupancy_status || 'occupied') : 'vacant',
        })
        .eq('id', tenant.id);
      if (error) throw error;
      toast.success(nextActive ? 'Tenant restored to active.' : 'Tenant archived.');
      await loadPropertyData();
      onRefreshDashboard?.();
    } catch (err) {
      toast.error(err.message || 'Could not update tenant status.');
    }
  }

  if (loading && !property) {
    return (
      <div className="py-16 text-center text-sm text-[#CBD5E1]">
        Loading property profile...
      </div>
    );
  }

  if (!property) {
    return (
      <div className="py-12 text-center space-y-4">
        <p className="text-sm text-[#CBD5E1]">Property not found or you do not have access to it.</p>
        <Link
          to="/dashboard?tab=properties"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-gold text-[#0A0A0A] text-xs font-heading font-bold uppercase tracking-wider"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Properties</span>
        </Link>
      </div>
    );
  }

  const activeTenants = tenants.filter((t) => t.is_active !== false);
  const archivedTenants = tenants.filter((t) => t.is_active === false);
  const primaryActiveTenant = activeTenants[0] || null;

  const displayGateCode = property.gate_code || localMeta.gate_code || '';
  const displayWaterShutoff = property.water_shutoff || localMeta.water_shutoff || '';
  const displayGasShutoff = property.gas_shutoff || '';
  const displayBreakerPanel = property.breaker_panel || localMeta.breaker_panel || '';
  const displayPetNotes = property.pet_notes || localMeta.pet_notes || '';

  // Build unified chronological timeline
  const timelineItems = [
    ...vaultRecords.map((r) => ({
      id: `vault-${r.id}`,
      kind: 'vault',
      date: r.service_date || r.created_at,
      title: r.service_type || 'Verified Vault Record',
      subtitle: r.performed_by || 'Nailed It Property Solutions',
      body: r.description || '',
      amountCents: r.cost || 0,
      attachments: r.record_attachments || [],
      raw: r,
    })),
    ...serviceRequests.map((w) => ({
      id: `req-${w.id}`,
      kind: 'requests',
      date: w.scheduled_date || w.created_at,
      title: w.title || 'Service Request',
      subtitle: `Status: ${(w.status || 'submitted').replace(/_/g, ' ')}`,
      body: w.priority ? `Priority: ${w.priority}` : '',
      raw: w,
    })),
    ...invoices.map((inv) => ({
      id: `inv-${inv.id}`,
      kind: 'invoices',
      date: inv.issue_date || inv.paid_at,
      title: `Invoice ${inv.invoice_number}`,
      subtitle: `${(inv.status || 'sent').toUpperCase()}${inv.payment_method ? ` • ${inv.payment_method}` : ''}`,
      body: inv.notes || '',
      amountDollars: Number(inv.total_due || 0),
      raw: inv,
    })),
  ].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  const filteredTimeline =
    historyFilter === 'all'
      ? timelineItems
      : historyFilter === 'equipment'
        ? []
        : timelineItems.filter((item) => item.kind === historyFilter);

  const showEquipmentSection = historyFilter === 'all' || historyFilter === 'equipment';

  const propertyDisplayAddress = `${formatPropertyAddress(property)}, ${property.city || 'Rome'}, ${property.state || 'GA'} ${property.zip || ''}`.trim();

  function handlePrintDossier() {
    setIsPrintingDossier(true);
    triggerPortalPrint(() => setIsPrintingDossier(false));
  }

  return (
    <div className="space-y-5">
      {/* HEADER BAR */}
      <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/dashboard?tab=properties"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-gold hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Properties</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {property.property_code && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/60 text-[#D4AF37] font-mono text-xs font-bold tracking-wider">
                {property.property_code}
              </span>
            )}
            {profile?.account_number && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/5 border border-white/15 text-[#CBD5E1] font-mono text-[11px]">
                Owner Acct: <strong className="text-white ml-1">{profile.account_number}</strong>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h2 className="text-xl sm:text-2xl font-heading font-bold uppercase tracking-wider text-white m-0">
                {property.label}
              </h2>
              {isMultiUnitProperty(property) && (
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-brand-gold/20 text-brand-gold border border-brand-gold/40">
                  Multi-Unit
                </span>
              )}
              <span className="bg-[#161616] text-brand-gold px-2.5 py-0.5 rounded text-[11px] font-mono uppercase border border-white/10">
                {property.property_type || 'Residential'}
              </span>
              {property.area && (
                <span className="bg-[#161616] text-[#CBD5E1] px-2.5 py-0.5 rounded text-[11px] font-mono border border-white/10">
                  {property.area}
                </span>
              )}
            </div>
            <p className="text-sm text-[#CBD5E1] flex items-center gap-1.5 m-0">
              <MapPin className="w-4 h-4 text-brand-gold shrink-0" />
              <span>{propertyDisplayAddress}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onRequestRepairForProperty?.(property.id)}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#D4AF37] hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Request Repair for This Property</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDossierModal(true)}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#141414] hover:bg-white/10 border border-white/15 hover:border-[#D4AF37]/60 text-white font-heading font-bold uppercase tracking-wider text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-brand-gold" />
              <span>Print / Export Dossier</span>
            </button>
          </div>
        </div>
      </div>

      {/* TWO-COLUMN TOP GRID: OVERVIEW & ACCESS + TENANT INFORMATION */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* OVERVIEW & ACCESS CARD */}
        <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 md:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-brand-gold" />
              <h3 className="text-sm font-heading font-bold uppercase tracking-wider text-white m-0">
                Overview &amp; Access
              </h3>
            </div>
            <button
              type="button"
              onClick={openEditSpecs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141414] border border-white/15 hover:border-brand-gold/60 text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-brand-gold" />
              <span>Edit</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
              <span className="text-[10px] uppercase tracking-wider text-[#9CA3AF] block">Property Type</span>
              <span className="text-white font-semibold capitalize mt-0.5 block">
                {(property.property_type || 'Residential').replace('_', ' ')}
              </span>
            </div>
            <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
              <span className="text-[10px] uppercase tracking-wider text-[#9CA3AF] block">Year Built / Sq Ft</span>
              <span className="text-white font-semibold font-number mt-0.5 block">
                {property.year_built || property.square_footage
                  ? [
                      property.year_built ? `Built ${property.year_built}` : null,
                      property.square_footage ? `${Number(property.square_footage).toLocaleString()} sq ft` : null,
                    ].filter(Boolean).join(' • ')
                  : localMeta.year_built_sqft || 'Not specified'}
              </span>
            </div>
            <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
              <span className="text-[10px] uppercase tracking-wider text-[#9CA3AF] block">Water Shutoff</span>
              <span className="text-white font-medium mt-0.5 block">
                {displayWaterShutoff || 'Not listed'}
              </span>
            </div>
            <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
              <span className="text-[10px] uppercase tracking-wider text-[#9CA3AF] block">Gas / Breaker Panel</span>
              <span className="text-white font-medium mt-0.5 block">
                {[displayGasShutoff, displayBreakerPanel].filter(Boolean).join(' • ') || 'Not listed'}
              </span>
            </div>
          </div>

          <div className="bg-[#111111] border border-white/10 rounded-lg p-3 space-y-1.5 text-xs">
            <div className="flex items-center gap-1.5 text-brand-gold font-bold uppercase tracking-wider text-[10px]">
              <Key className="w-3.5 h-3.5" />
              <span>Access, Lockbox &amp; Pet Notes</span>
            </div>
            <p className="text-[#CBD5E1] m-0">
              <strong className="text-white">Lockbox / Gate:</strong> {displayGateCode || 'None on file'}
            </p>
            {displayPetNotes && (
              <p className="text-[#CBD5E1] m-0">
                <strong className="text-white">Pets:</strong> {displayPetNotes}
              </p>
            )}
            {property.notes && (
              <p className="text-[#CBD5E1] m-0">
                <strong className="text-white">Notes:</strong> {property.notes}
              </p>
            )}
          </div>
        </div>

        {/* TENANT INFORMATION CARD (SHARED WITH NAILED IT) */}
        <div className="bg-[#0A0A0A] border border-brand-gold/30 rounded-xl p-4 md:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-brand-gold" />
                <h3 className="text-sm font-heading font-bold uppercase tracking-wider text-white m-0">
                  Tenant Information
                </h3>
              </div>
              <p className="text-[11px] text-[#9CA3AF] mt-0.5 m-0">
                Shared with Nailed It dispatch for maintenance scheduling &amp; calls.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddTenant}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0A0A0A] text-xs font-heading font-bold uppercase tracking-wider cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Tenant</span>
            </button>
          </div>

          {activeTenants.length === 0 ? (() => {
            const occ = resolvePropertyOccupancy(property, null, localMeta);
            return (
              <div className="bg-[#111111] border border-dashed border-white/15 rounded-xl p-5 text-center space-y-2">
                <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  occ.tone === 'emerald'
                    ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/50'
                    : occ.tone === 'amber'
                      ? 'bg-amber-950/60 text-amber-300 border border-amber-700/50'
                      : 'bg-white/10 text-[#CBD5E1]'
                }`}>
                  {occ.label}
                </span>
                <p className="text-xs text-[#9CA3AF] m-0">
                  No tenant on file for this property. Add a tenant if this is a rental so Charles &amp; dispatch know who to contact and entry notice requirements.
                </p>
              </div>
            );
          })() : (
            <div className="space-y-3">
              {activeTenants.map((t) => (
                <div key={t.id} className="bg-[#111111] border border-white/10 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-bold text-white m-0">{t.full_name}</h4>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          t.occupancy_status === 'occupied'
                            ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/50'
                            : t.occupancy_status === 'turnover'
                              ? 'bg-amber-950/60 text-amber-300 border border-amber-700/50'
                              : 'bg-white/10 text-[#CBD5E1] border border-white/15'
                        }`}>
                          {t.occupancy_status || 'occupied'}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#CBD5E1]">
                        {t.phone && (
                          <span className="inline-flex items-center gap-1 font-number">
                            <Phone className="w-3 h-3 text-brand-gold" />
                            {t.phone}
                          </span>
                        )}
                        {t.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3 h-3 text-brand-gold" />
                            {t.email}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF]">
                          <MessageSquare className="w-3 h-3 text-brand-gold" />
                          Prefers: <strong className="text-white uppercase">{t.preferred_contact_method || 'phone'}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditTenant(t)}
                        className="p-1.5 rounded-lg text-[#CBD5E1] hover:text-brand-gold hover:bg-white/5 cursor-pointer"
                        title="Edit tenant"
                        aria-label="Edit tenant"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleArchiveTenant(t)}
                        className="p-1.5 rounded-lg text-[#CBD5E1] hover:text-amber-300 hover:bg-white/5 cursor-pointer"
                        title="Archive tenant"
                        aria-label="Archive tenant"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10 text-[11px]">
                    {t.allow_direct_maintenance_contact ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 font-semibold">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Direct Maintenance Contact Authorized
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-950/60 border border-amber-700/50 text-amber-300 font-semibold">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Contact Owner First
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[#CBD5E1] font-number">
                      <Clock className="w-3 h-3 text-brand-gold" />
                      {t.entry_notice_hours ?? 24}h Entry Notice
                    </span>
                    {(t.lease_start || t.lease_end) && (
                      <span className="text-[#9CA3AF] font-number">
                        Lease: {t.lease_start || '—'} → {t.lease_end || 'Ongoing'}
                      </span>
                    )}
                  </div>

                  {t.access_notes && (
                    <p className="text-xs text-[#CBD5E1] bg-[#0A0A0A] border border-white/10 rounded-lg p-2.5 m-0">
                      <strong className="text-white">Access / Entry Notes:</strong> {t.access_notes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {archivedTenants.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowArchivedTenants((v) => !v)}
                className="text-[11px] font-semibold text-[#9CA3AF] hover:text-brand-gold cursor-pointer"
              >
                {showArchivedTenants ? 'Hide' : 'Show'} Archived Tenants ({archivedTenants.length})
              </button>
              {showArchivedTenants && (
                <div className="mt-2 space-y-2">
                  {archivedTenants.map((t) => (
                    <div key={t.id} className="bg-[#111111]/60 border border-white/5 rounded-lg p-2.5 flex items-center justify-between gap-2 text-xs text-[#9CA3AF]">
                      <div>
                        <span className="text-white/70 font-semibold">{t.full_name}</span>
                        {t.lease_end && <span className="ml-2 font-number">(Ended {t.lease_end})</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleArchiveTenant(t)}
                        className="text-[11px] text-brand-gold hover:underline cursor-pointer"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* DOCUMENTED PROPERTY HISTORY (SCOPED STRICTLY TO THIS PROPERTY ID) */}
      <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 md:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-base font-heading font-bold uppercase tracking-wider text-white m-0">
              Documented Property History
            </h3>
            <p className="text-xs text-[#9CA3AF] mt-0.5 m-0">
              Scoped strictly to <strong className="text-brand-gold font-mono">{property.property_code || property.label}</strong> ({vaultRecords.length} Vault • {serviceRequests.length} Requests • {invoices.length} Invoices • {equipment.length} Equipment)
            </p>
          </div>

          <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-1.5 py-1">
            {HISTORY_FILTERS.map((f) => {
              const active = historyFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryFilter(f.id)}
                  className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap rounded-full transition-colors cursor-pointer shrink-0 border ${
                    active
                      ? 'bg-[#D4AF37] text-[#0A0A0A] border-[#D4AF37] font-bold'
                      : 'bg-[#141414] text-[#CBD5E1] border-[#262626] hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Chronological Timeline (Vault / Requests / Invoices) */}
        {historyFilter !== 'equipment' && (
          filteredTimeline.length === 0 ? (
            <div className="bg-[#111111] border border-white/10 rounded-xl p-6 text-center text-xs text-[#9CA3AF]">
              No matching timeline entries recorded for this property yet.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTimeline.map((item) => {
                const Icon = item.kind === 'vault' ? FileText : item.kind === 'invoices' ? Receipt : Wrench;
                const badgeLabel =
                  item.kind === 'vault' ? 'Vault Record' : item.kind === 'invoices' ? 'Invoice' : 'Service Request';
                return (
                  <div key={item.id} className="bg-[#111111] border border-white/10 rounded-xl p-4 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold shrink-0 mt-0.5">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-brand-gold/15 text-brand-gold border border-brand-gold/35">
                              {badgeLabel}
                            </span>
                            <span className="text-xs text-[#9CA3AF] font-number">
                              {item.date ? String(item.date).slice(0, 10) : '—'}
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-white mt-1 m-0">{item.title}</h4>
                          <p className="text-xs text-[#9CA3AF] m-0">{item.subtitle}</p>
                        </div>
                      </div>
                      {item.kind === 'invoices' && (
                        <span className="text-sm font-number font-bold text-brand-gold">
                          ${item.amountDollars.toFixed(2)}
                        </span>
                      )}
                      {item.kind === 'vault' && item.amountCents > 0 && (
                        <span className="text-xs font-number font-semibold text-white">
                          ${(item.amountCents / 100).toFixed(2)}
                        </span>
                      )}
                    </div>

                    {item.body && (
                      <p className="text-xs text-[#CBD5E1] leading-relaxed m-0 pl-10">{item.body}</p>
                    )}

                    {Array.isArray(item.attachments) && item.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 pl-10 pt-1">
                        {item.attachments.map((att) => {
                          const url = signedUrls[att.file_path];
                          if (!url) return null;
                          return (
                            <a
                              key={att.id || att.file_path}
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0A0A0A] border border-white/15 hover:border-brand-gold text-[11px] text-brand-gold"
                            >
                              <span>{att.label || 'Verified Photo'}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* REGISTERED MECHANICAL EQUIPMENT & WARRANTIES */}
        {showEquipmentSection && (
          <div className="pt-2 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-brand-gold" />
                <h4 className="text-xs font-heading font-bold uppercase tracking-wider text-brand-gold m-0">
                  Registered Equipment &amp; Warranties ({equipment.length})
                </h4>
              </div>
              <Link
                to="/dashboard?tab=properties"
                className="text-[11px] text-[#CBD5E1] hover:text-brand-gold"
              >
                Manage Registry &rarr;
              </Link>
            </div>

            {equipment.length === 0 ? (
              <div className="bg-[#111111] border border-white/10 rounded-xl p-4 text-xs text-[#9CA3AF]">
                No mechanical equipment registered for this property yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {equipment.map((eq) => (
                  <div key={eq.id} className="bg-[#111111] border border-white/10 rounded-xl p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white">{eq.equipment_type}</span>
                      {eq.warranty_expiration && (
                        <span className="text-[10px] font-number px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-700/40">
                          Warranty: {String(eq.warranty_expiration).slice(0, 10)}
                        </span>
                      )}
                    </div>
                    {eq.brand && <p className="text-[#CBD5E1] m-0">Brand: <strong className="text-white">{eq.brand}</strong></p>}
                    {(eq.model_number || eq.serial_number) && (
                      <p className="text-[#9CA3AF] font-mono text-[11px] m-0">
                        {eq.model_number ? `Model: ${eq.model_number}` : ''}{eq.model_number && eq.serial_number ? ' • ' : ''}{eq.serial_number ? `S/N: ${eq.serial_number}` : ''}
                      </p>
                    )}
                    {eq.notes && <p className="text-[#9CA3AF] text-[11px] m-0 pt-1">{eq.notes}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* EDIT PROPERTY SPECS & ACCESS MODAL */}
      {editSpecsOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditSpecsOpen(false);
          }}
        >
          <form
            onSubmit={saveSpecs}
            className="w-full max-w-xl bg-[#111111] border border-brand-gold/40 rounded-t-2xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#141414]">
              <h3 className="text-sm font-heading font-bold uppercase tracking-wider text-white m-0">
                Edit Property Specs &amp; Access
              </h3>
              <button
                type="button"
                onClick={() => setEditSpecsOpen(false)}
                className="p-1.5 rounded-lg text-[#CBD5E1] hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Property Name / Label</label>
                  <input
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    value={specsForm.label}
                    onChange={(e) => setSpecsForm({ ...specsForm, label: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Property Type</label>
                  <select
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    value={specsForm.property_type}
                    onChange={(e) => setSpecsForm({ ...specsForm, property_type: e.target.value })}
                  >
                    <option value="residential" className="bg-[#0A0A0A] text-white">Residential</option>
                    <option value="single_family" className="bg-[#0A0A0A] text-white">Single Family</option>
                    <option value="multi_unit" className="bg-[#0A0A0A] text-white">Multi-Unit</option>
                    <option value="commercial" className="bg-[#0A0A0A] text-white">Commercial</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Year Built</label>
                  <input
                    type="number"
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    placeholder="e.g. 1998"
                    value={specsForm.year_built}
                    onChange={(e) => setSpecsForm({ ...specsForm, year_built: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Square Footage</label>
                  <input
                    type="number"
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    placeholder="e.g. 2200"
                    value={specsForm.square_footage}
                    onChange={(e) => setSpecsForm({ ...specsForm, square_footage: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Water Shutoff Location</label>
                  <input
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    placeholder="e.g. Front flower bed / basement north wall"
                    value={specsForm.water_shutoff}
                    onChange={(e) => setSpecsForm({ ...specsForm, water_shutoff: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Gas Shutoff</label>
                  <input
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    placeholder="e.g. Left exterior meter"
                    value={specsForm.gas_shutoff}
                    onChange={(e) => setSpecsForm({ ...specsForm, gas_shutoff: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Breaker Panel Location</label>
                  <input
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    placeholder="e.g. Garage left wall"
                    value={specsForm.breaker_panel}
                    onChange={(e) => setSpecsForm({ ...specsForm, breaker_panel: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Lockbox / Gate Code</label>
                  <input
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    placeholder="e.g. Gate #4421 / Lockbox on back rail"
                    value={specsForm.gate_code}
                    onChange={(e) => setSpecsForm({ ...specsForm, gate_code: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Pet Notes</label>
                <input
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                  placeholder="e.g. Friendly dog in fenced backyard"
                  value={specsForm.pet_notes}
                  onChange={(e) => setSpecsForm({ ...specsForm, pet_notes: e.target.value })}
                />
              </div>
              <div>
                <label className="block font-bold uppercase text-[#CBD5E1] mb-1">General Property Notes</label>
                <textarea
                  rows={2}
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                  value={specsForm.notes}
                  onChange={(e) => setSpecsForm({ ...specsForm, notes: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-white/10 bg-[#141414]">
              <button
                type="button"
                onClick={() => setEditSpecsOpen(false)}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs font-bold uppercase text-[#CBD5E1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSpecs}
                className="px-5 py-2 rounded-lg bg-[#D4AF37] text-[#0A0A0A] text-xs font-heading font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                {savingSpecs ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* ADD / EDIT TENANT MODAL */}
      {tenantModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTenantModalOpen(false);
          }}
        >
          <form
            onSubmit={saveTenant}
            className="w-full max-w-xl bg-[#111111] border border-brand-gold/40 rounded-t-2xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#141414]">
              <h3 className="text-sm font-heading font-bold uppercase tracking-wider text-white m-0">
                {editingTenant ? 'Edit Tenant Information' : 'Add Tenant for This Property'}
              </h3>
              <button
                type="button"
                onClick={() => setTenantModalOpen(false)}
                className="p-1.5 rounded-lg text-[#CBD5E1] hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div>
                <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Tenant Full Name *</label>
                <input
                  required
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                  placeholder="e.g. Jordan Smith"
                  value={tenantForm.full_name}
                  onChange={(e) => setTenantForm({ ...tenantForm, full_name: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Phone Number</label>
                  <input
                    type="tel"
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    placeholder="(706) 555-0199"
                    value={tenantForm.phone}
                    onChange={(e) => setTenantForm({ ...tenantForm, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Email Address</label>
                  <input
                    type="email"
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    placeholder="tenant@example.com"
                    value={tenantForm.email}
                    onChange={(e) => setTenantForm({ ...tenantForm, email: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Preferred Contact</label>
                  <select
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    value={tenantForm.preferred_contact_method}
                    onChange={(e) => setTenantForm({ ...tenantForm, preferred_contact_method: e.target.value })}
                  >
                    <option value="phone" className="bg-[#0A0A0A] text-white">Phone Call</option>
                    <option value="sms" className="bg-[#0A0A0A] text-white">SMS Text</option>
                    <option value="email" className="bg-[#0A0A0A] text-white">Email</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Occupancy Status</label>
                  <select
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    value={tenantForm.occupancy_status}
                    onChange={(e) => setTenantForm({ ...tenantForm, occupancy_status: e.target.value })}
                  >
                    <option value="occupied" className="bg-[#0A0A0A] text-white">Occupied</option>
                    <option value="turnover" className="bg-[#0A0A0A] text-white">Turnover / Make-Ready</option>
                    <option value="vacant" className="bg-[#0A0A0A] text-white">Vacant</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Lease Start</label>
                  <input
                    type="date"
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    value={tenantForm.lease_start}
                    onChange={(e) => setTenantForm({ ...tenantForm, lease_start: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Lease End</label>
                  <input
                    type="date"
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    value={tenantForm.lease_end}
                    onChange={(e) => setTenantForm({ ...tenantForm, lease_end: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Required Entry Notice (Hours)</label>
                <input
                  type="number"
                  min="0"
                  max="168"
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                  value={tenantForm.entry_notice_hours}
                  onChange={(e) => setTenantForm({ ...tenantForm, entry_notice_hours: e.target.value })}
                />
              </div>

              <div>
                <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Access / Pet / Parking Notes</label>
                <textarea
                  rows={2}
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                  placeholder="Lockbox/gate code, pets, parking instructions, best call times..."
                  value={tenantForm.access_notes}
                  onChange={(e) => setTenantForm({ ...tenantForm, access_notes: e.target.value })}
                />
              </div>

              {/* PROMINENT DIRECT-CONTACT TOGGLE */}
              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-brand-gold/10 border border-brand-gold/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tenantForm.allow_direct_maintenance_contact}
                  onChange={(e) =>
                    setTenantForm({ ...tenantForm, allow_direct_maintenance_contact: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-[#D4AF37]"
                />
                <span>
                  <strong className="text-white block text-xs uppercase tracking-wider">
                    Share with Nailed It for Maintenance Calls
                  </strong>
                  <span className="text-[11px] text-[#CBD5E1] block mt-0.5 leading-snug">
                    Authorize Charles &amp; Nailed It dispatch to call or text this tenant directly for repair scheduling and arrival updates.
                  </span>
                </span>
              </label>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-white/10 bg-[#141414]">
              <button
                type="button"
                onClick={() => setTenantModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs font-bold uppercase text-[#CBD5E1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTenant}
                className="px-5 py-2 rounded-lg bg-[#D4AF37] text-[#0A0A0A] text-xs font-heading font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                {savingTenant ? 'Saving...' : 'Save Tenant Info'}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* OFFICIAL CERTIFIED PROPERTY DOSSIER PRINT MODAL */}
      {showDossierModal && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[115] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDossierModal(false);
          }}
        >
          <div className="w-full max-w-4xl bg-[#111111] border border-brand-gold/50 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 bg-[#141414]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-brand-gold" />
                <h3 className="text-sm font-heading font-bold uppercase tracking-wider text-white m-0">
                  Certified Property Dossier — {property.property_code || property.label}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintDossier}
                  className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#0A0A0A] text-xs font-heading font-bold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDossierModal(false)}
                  className="p-2 rounded-lg text-[#CBD5E1] hover:text-white cursor-pointer"
                  aria-label="Close dossier preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 sm:p-6 overflow-y-auto bg-[#0A0A0A]">
              {(() => {
                const dossierSheet = (
                  <OfficialCertifiedRecordSheet
                    showGuides={false}
                    businessAddress={businessAddress}
                    recordId={property.property_code || `NIPS-PROP-${property.id.slice(0, 6).toUpperCase()}`}
                    issueDate={getEasternDateISO()}
                    recipientName={`${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() || 'Property Owner'}
                    mailingStreet={formatPropertyAddress(property)}
                    mailingCityStateZip={`${property.city || 'Rome'}, ${property.state || 'GA'} ${property.zip || ''}`.trim()}
                    propertyDisplayAddress={`${property.property_code ? `[${property.property_code}] ` : ''}${propertyDisplayAddress}`}
                    planLabel={profile?.account_number || 'Verified Client'}
                    entriesLabel={`${vaultRecords.length} Verified ${vaultRecords.length === 1 ? 'Entry' : 'Entries'}`}
                    serviceRows={vaultRecords.map((r) => ({
                      id: r.id,
                      date: r.service_date || r.created_at,
                      category: r.service_type || 'Verified Service',
                      description: r.description || '',
                      tech: r.performed_by || 'Nailed It Team',
                      amountCents: r.cost || 0,
                    }))}
                    equipment={equipment}
                    photos={vaultRecords.flatMap((r) =>
                      (r.record_attachments || [])
                        .map((att, idx) => {
                          const url = signedUrls[att.file_path];
                          return url ? { path: `${r.id}-${idx}`, url } : null;
                        })
                        .filter(Boolean)
                    )}
                    inspectorSummary={
                      primaryActiveTenant
                        ? `Active Tenant on File: ${primaryActiveTenant.full_name} (${primaryActiveTenant.occupancy_status || 'occupied'})`
                        : ''
                    }
                    sections={{
                      accountSummary: true,
                      serviceHistory: true,
                      assetsRegistry: equipment.length > 0,
                      billingSummary: false,
                      servicePhotos: true,
                      privateAccessNotes: false,
                    }}
                  />
                );
                return (
                  <>
                    <div className="overflow-x-auto pb-3">{dossierSheet}</div>
                    {isPrintingDossier && <PrintPortal>{dossierSheet}</PrintPortal>}
                  </>
                );
              })()}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
