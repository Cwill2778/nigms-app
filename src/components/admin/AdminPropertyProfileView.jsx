import { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Phone,
  Mail,
  MessageSquare,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Key,
  Building2,
  Users,
  FileText,
  Wrench,
  Receipt,
  Cpu,
  Plus,
  Pencil,
  ExternalLink,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { resolveSignedUrlsBatch } from '../../lib/storageUrls';
import { formatPropertyAddress } from '../../utils/propertyLabel';
import { resolvePortalProfileId } from '../../utils/portalSync';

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

export function AdminPropertyProfileView({ propertyId, onBack, onOpenCustomer }) {
  const [loading, setLoading] = useState(true);
  const [portalProperty, setPortalProperty] = useState(null);
  const [crmProperty, setCrmProperty] = useState(null);
  const [ownerCustomer, setOwnerCustomer] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [vaultRecords, setVaultRecords] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [signedUrls, setSignedUrls] = useState({});
  const [filter, setFilter] = useState('all');

  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState(null);
  const [tenantForm, setTenantForm] = useState(EMPTY_TENANT);
  const [savingTenant, setSavingTenant] = useState(false);

  const loadAll = useCallback(async () => {
    if (!propertyId) return;
    setLoading(true);
    try {
      const [cpRes, crmRes] = await Promise.all([
        supabase.from('customer_properties').select('*').eq('id', propertyId).maybeSingle(),
        supabase.from('properties').select('*').eq('id', propertyId).maybeSingle(),
      ]);

      let cp = cpRes.data || null;
      let crm = crmRes.data || null;
      let owner = null;

      if (crm?.owner_id) {
        const { data: cRow } = await supabase.from('customers').select('*').eq('id', crm.owner_id).maybeSingle();
        owner = cRow || null;
      } else if (cp?.customer_id) {
        const { data: cRow } = await supabase
          .from('customers')
          .select('*')
          .eq('auth_user_id', cp.customer_id)
          .limit(1)
          .maybeSingle();
        owner = cRow || null;
        if (!owner) {
          const { data: prof } = await supabase
            .from('customer_profiles')
            .select('*')
            .eq('id', cp.customer_id)
            .maybeSingle();
          if (prof) {
            owner = {
              id: null,
              auth_user_id: prof.id,
              first_name: prof.first_name,
              last_name: prof.last_name,
              email: prof.email,
              phone: prof.phone,
              account_number: prof.account_number,
            };
          }
        }
      }

      // Pair the counterpart table if only one was found
      if (crm && !cp && owner) {
        const portalUid = owner.auth_user_id || (await resolvePortalProfileId(owner));
        if (portalUid) {
          const { data: cpList } = await supabase
            .from('customer_properties')
            .select('*')
            .eq('customer_id', portalUid);
          if (cpList?.length) {
            cp =
              cpList.find((r) => r.property_code && crm.property_code && r.property_code === crm.property_code) ||
              cpList.find(
                (r) =>
                  (r.address_line1 || '').trim().toLowerCase() === (crm.address_line_1 || '').trim().toLowerCase() &&
                  (r.unit_label || '').trim().toLowerCase() === (crm.unit_label || '').trim().toLowerCase()
              ) ||
              null;
          }
        }
      } else if (cp && !crm && owner?.id) {
        const { data: crmList } = await supabase
          .from('properties')
          .select('*')
          .eq('owner_id', owner.id);
        if (crmList?.length) {
          crm =
            crmList.find((r) => r.property_code && cp.property_code && r.property_code === cp.property_code) ||
            crmList.find(
              (r) =>
                (r.address_line_1 || '').trim().toLowerCase() === (cp.address_line1 || '').trim().toLowerCase() &&
                (r.unit_label || '').trim().toLowerCase() === (cp.unit_label || '').trim().toLowerCase()
            ) ||
            null;
        }
      }

      setPortalProperty(cp);
      setCrmProperty(crm);
      setOwnerCustomer(owner);

      const propIds = Array.from(new Set([cp?.id, crm?.id].filter(Boolean)));
      if (propIds.length === 0) {
        setTenants([]);
        setVaultRecords([]);
        setWorkOrders([]);
        setInvoices([]);
        setEquipment([]);
        return;
      }

      const tenantOrParts = [];
      if (cp?.id) tenantOrParts.push(`property_id.eq.${cp.id}`);
      if (crm?.id) tenantOrParts.push(`crm_property_id.eq.${crm.id}`);

      const [tRes, vRes, woRes, invRes, eqRes] = await Promise.all([
        tenantOrParts.length > 0
          ? supabase
              .from('property_tenants')
              .select('*')
              .or(tenantOrParts.join(','))
              .order('is_active', { ascending: false })
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [] }),
        cp?.id
          ? supabase
              .from('property_records')
              .select('*, record_attachments(*)')
              .eq('property_id', cp.id)
              .order('service_date', { ascending: false })
          : Promise.resolve({ data: [] }),
        supabase
          .from('work_orders')
          .select('*')
          .in('property_id', propIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('invoices')
          .select('*')
          .in('property_id', propIds)
          .order('issue_date', { ascending: false }),
        cp?.id
          ? supabase
              .from('property_equipment')
              .select('*')
              .eq('property_id', cp.id)
              .order('equipment_type')
          : Promise.resolve({ data: [] }),
      ]);

      setTenants(tRes.error ? [] : tRes.data || []);
      const vRows = vRes.error ? [] : vRes.data || [];
      setVaultRecords(vRows);
      setWorkOrders(woRes.error ? [] : woRes.data || []);
      setInvoices(invRes.error ? [] : invRes.data || []);
      setEquipment(eqRes.error ? [] : eqRes.data || []);

      const allPaths = vRows.flatMap((r) =>
        (r.record_attachments || []).map((a) => a.file_path).filter(Boolean)
      );
      if (allPaths.length > 0) {
        const urlMap = await resolveSignedUrlsBatch(
          Array.from(new Set(allPaths)),
          'property-records',
          owner?.id || cp?.customer_id || null
        );
        setSignedUrls(urlMap);
      } else {
        setSignedUrls({});
      }
    } catch (err) {
      console.error('AdminPropertyProfileView load error:', err);
      toast.error('Failed to load property profile.');
    } finally {
      setLoading(false);
    }
  }, [propertyId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadAll();
    });
    return () => { active = false; };
  }, [loadAll]);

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
      toast.error('Tenant name is required.');
      return;
    }
    setSavingTenant(true);
    try {
      let targetPortalPropId = portalProperty?.id || null;
      if (!targetPortalPropId && crmProperty && ownerCustomer) {
        const portalUid = ownerCustomer.auth_user_id || (await resolvePortalProfileId(ownerCustomer));
        if (portalUid) {
          const { data: createdCp, error: cpErr } = await supabase
            .from('customer_properties')
            .insert({
              customer_id: portalUid,
              label: crmProperty.building_name || crmProperty.unit_label || crmProperty.address_line_1,
              address_line1: crmProperty.address_line_1,
              city: crmProperty.city || 'Rome',
              state: crmProperty.state || 'GA',
              zip: crmProperty.zip_code || '30161',
              property_type: crmProperty.property_type || 'single_family',
              unit_label: crmProperty.unit_label || null,
              building_name: crmProperty.building_name || null,
              property_code: crmProperty.property_code || null,
            })
            .select('id')
            .single();
          if (!cpErr && createdCp?.id) {
            targetPortalPropId = createdCp.id;
          }
        }
      }

      if (!targetPortalPropId) {
        toast.error('This client does not have a linked portal account yet. Have them claim their account before attaching portal-synced tenants.');
        return;
      }

      const payload = {
        property_id: targetPortalPropId,
        crm_property_id: crmProperty?.id || null,
        owner_id: portalProperty?.customer_id || ownerCustomer?.auth_user_id || null,
        customer_id: ownerCustomer?.id || null,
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
        const { error } = await supabase.from('property_tenants').update(payload).eq('id', editingTenant.id);
        if (error) throw error;
        toast.success('Tenant updated.');
      } else {
        const { error } = await supabase.from('property_tenants').insert({ ...payload, is_active: true });
        if (error) throw error;
        toast.success('Tenant added to property.');
      }
      setTenantModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not save tenant.');
    } finally {
      setSavingTenant(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-[#A0A0A0] py-8">Loading property profile...</p>;
  }

  const activeProp = portalProperty || crmProperty;
  if (!activeProp) {
    return (
      <div className="space-y-4 py-8">
        <p className="text-sm text-[#CBD5E1]">Property record not found.</p>
        <button type="button" className="btn-sm" onClick={onBack}>
          ← Back
        </button>
      </div>
    );
  }

  const propertyCode = portalProperty?.property_code || crmProperty?.property_code || '';
  const displayAddr = formatPropertyAddress(activeProp);
  const cityStateZip = `${activeProp.city || 'Rome'}, ${activeProp.state || 'GA'} ${activeProp.zip || activeProp.zip_code || ''}`.trim();
  const activeTenants = tenants.filter((t) => t.is_active !== false);

  const timeline = [
    ...vaultRecords.map((r) => ({
      id: `vault-${r.id}`,
      kind: 'vault',
      date: r.service_date || r.created_at,
      title: r.service_type || 'Vault Record',
      subtitle: r.performed_by || 'Nailed It Team',
      body: r.description || '',
      attachments: r.record_attachments || [],
    })),
    ...workOrders.map((w) => ({
      id: `wo-${w.id}`,
      kind: 'work_orders',
      date: w.scheduled_date || w.created_at,
      title: w.title || 'Work Order',
      subtitle: `${(w.status || 'pending').replace(/_/g, ' ').toUpperCase()} • Tech: ${w.assigned_technician || 'Unassigned'}`,
      body: w.description || '',
    })),
    ...invoices.map((inv) => ({
      id: `inv-${inv.id}`,
      kind: 'invoices',
      date: inv.issue_date || inv.paid_at,
      title: `Invoice ${inv.invoice_number}`,
      subtitle: `${(inv.status || 'sent').toUpperCase()} • $${Number(inv.total_due || 0).toFixed(2)}`,
      body: inv.notes || '',
    })),
  ].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  const visibleTimeline =
    filter === 'all' ? timeline : filter === 'equipment' ? [] : timeline.filter((t) => t.kind === filter);

  return (
    <div className="space-y-4">
      {/* HEADER */}
      <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D4AF37] hover:text-white cursor-pointer bg-transparent border-none p-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to CRM</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {propertyCode && (
              <span className="px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/60 text-[#D4AF37] font-mono text-xs font-bold">
                {propertyCode}
              </span>
            )}
            {ownerCustomer?.account_number && (
              <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/15 text-[#CBD5E1] font-mono text-[11px]">
                Owner Acct: <strong className="text-white">{ownerCustomer.account_number}</strong>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="!mb-1 !pb-0 !border-none text-lg sm:text-xl text-white">
              {activeProp.label || activeProp.building_name || displayAddr}
            </h2>
            <p className="text-xs sm:text-sm text-[#CBD5E1] m-0">
              {displayAddr} &bull; {cityStateZip}
            </p>
          </div>
          {ownerCustomer && (
            <div className="flex items-center gap-2 bg-[#141414] border border-white/10 rounded-lg px-3 py-2 text-xs">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-[#9CA3AF] block">Property Owner</span>
                <strong className="text-white">
                  {ownerCustomer.first_name} {ownerCustomer.last_name}
                </strong>
                {ownerCustomer.phone && <span className="text-[#CBD5E1] ml-2 font-mono">{ownerCustomer.phone}</span>}
              </div>
              {ownerCustomer.id && onOpenCustomer && (
                <button
                  type="button"
                  onClick={() => onOpenCustomer(ownerCustomer)}
                  className="btn-sm ml-2"
                >
                  Open CRM
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* HIGHLIGHTED TENANT & MAINTENANCE CALL INFO CARD */}
      <div className="bg-[#0A0A0A] border-2 border-[#D4AF37]/60 rounded-xl p-4 space-y-3 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#D4AF37]" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#D4AF37] m-0">
              Tenant &amp; Maintenance Call Info
            </h3>
          </div>
          <button
            type="button"
            onClick={openAddTenant}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0A0A0A] text-xs font-bold uppercase tracking-wider cursor-pointer border-none"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Tenant</span>
          </button>
        </div>

        {activeTenants.length === 0 ? (
          <div className="p-4 rounded-lg bg-[#141414] border border-white/10 text-xs text-[#CBD5E1] flex items-center justify-between gap-3">
            <span>No active tenant on file — contact property owner directly for scheduling &amp; access.</span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[#9CA3AF] text-[10px] font-bold uppercase">
              Vacant / Owner-Occupied
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {activeTenants.map((t) => {
              const telHref = t.phone ? `tel:${t.phone.replace(/[^0-9+]/g, '')}` : null;
              const smsHref = t.phone ? `sms:${t.phone.replace(/[^0-9+]/g, '')}` : null;
              return (
                <div key={t.id} className="bg-[#141414] border border-white/15 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-white text-sm">{t.full_name}</strong>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-950/70 text-emerald-300 border border-emerald-700/50">
                          {t.occupancy_status || 'occupied'}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                        {telHref && (
                          <a
                            href={telHref}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#D4AF37] text-[#0A0A0A] font-bold font-mono no-underline hover:opacity-90"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>{t.phone}</span>
                          </a>
                        )}
                        {smsHref && (
                          <a
                            href={smsHref}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 text-white border border-white/15 font-semibold no-underline hover:border-[#D4AF37]"
                          >
                            <MessageSquare className="w-3 h-3 text-[#D4AF37]" />
                            <span>Text</span>
                          </a>
                        )}
                        {t.email && (
                          <a
                            href={`mailto:${t.email}`}
                            className="inline-flex items-center gap-1 text-[#CBD5E1] hover:text-[#D4AF37] no-underline"
                          >
                            <Mail className="w-3 h-3 text-[#D4AF37]" />
                            <span>{t.email}</span>
                          </a>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditTenant(t)}
                      className="p-1.5 rounded-lg bg-white/5 text-[#CBD5E1] hover:text-[#D4AF37] cursor-pointer border-none"
                      title="Edit tenant"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10 text-[11px]">
                    {t.allow_direct_maintenance_contact ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-600/50 text-emerald-300 font-bold">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Direct Contact Authorized
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-950/70 border border-amber-500/60 text-amber-300 font-bold">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Contact Owner First
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[#CBD5E1] uppercase font-mono">
                      Prefers: {t.preferred_contact_method || 'phone'}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[#CBD5E1] font-mono">
                      <Clock className="w-3 h-3 text-[#D4AF37]" />
                      {t.entry_notice_hours ?? 24}h Notice
                    </span>
                  </div>

                  {t.access_notes && (
                    <div className="p-2.5 rounded-lg bg-[#0A0A0A] border border-white/10 text-xs text-[#CBD5E1]">
                      <strong className="text-[#D4AF37]">Lockbox / Pet / Entry Notes:</strong> {t.access_notes}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* PROPERTY SPECS SUMMARY */}
      <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4">
        <div className="flex items-center gap-2 mb-3 text-xs font-bold uppercase tracking-wider text-white">
          <Building2 className="w-4 h-4 text-[#D4AF37]" />
          <span>Property Specs &amp; Shutoffs</span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="bg-[#141414] border border-white/10 rounded-lg p-2.5">
            <span className="text-[10px] uppercase text-[#9CA3AF] block">Type / Zone</span>
            <span className="text-white font-semibold capitalize">
              {(activeProp.property_type || 'Residential').replace('_', ' ')}
              {activeProp.zone || activeProp.area ? ` • ${activeProp.zone || activeProp.area}` : ''}
            </span>
          </div>
          <div className="bg-[#141414] border border-white/10 rounded-lg p-2.5">
            <span className="text-[10px] uppercase text-[#9CA3AF] block">Lockbox / Gate Code</span>
            <span className="text-white font-mono">
              <Key className="w-3 h-3 inline text-[#D4AF37] mr-1" />
              {portalProperty?.gate_code || crmProperty?.gate_code || 'None'}
            </span>
          </div>
          <div className="bg-[#141414] border border-white/10 rounded-lg p-2.5">
            <span className="text-[10px] uppercase text-[#9CA3AF] block">Water / Gas Shutoff</span>
            <span className="text-white">
              {[portalProperty?.water_shutoff, portalProperty?.gas_shutoff].filter(Boolean).join(' • ') || 'Not listed'}
            </span>
          </div>
          <div className="bg-[#141414] border border-white/10 rounded-lg p-2.5">
            <span className="text-[10px] uppercase text-[#9CA3AF] block">Breaker / Pets</span>
            <span className="text-white">
              {[portalProperty?.breaker_panel, portalProperty?.pet_notes].filter(Boolean).join(' • ') || 'Not listed'}
            </span>
          </div>
        </div>
      </div>

      {/* SCOPED DOCUMENTED HISTORY */}
      <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-white m-0">
            Documented Property History
          </h3>
          <div className="admin-subtabs !mb-0 !py-0">
            {[
              { id: 'all', label: `All (${timeline.length + equipment.length})` },
              { id: 'vault', label: `Vault (${vaultRecords.length})` },
              { id: 'work_orders', label: `Work Orders (${workOrders.length})` },
              { id: 'invoices', label: `Invoices (${invoices.length})` },
              { id: 'equipment', label: `Equipment (${equipment.length})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`admin-subtab${filter === f.id ? ' admin-subtab--active' : ''}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filter !== 'equipment' && (
          visibleTimeline.length === 0 ? (
            <p className="empty-state">No documented history records for this property yet.</p>
          ) : (
            <div className="space-y-2.5">
              {visibleTimeline.map((item) => {
                const Icon = item.kind === 'vault' ? FileText : item.kind === 'invoices' ? Receipt : Wrench;
                return (
                  <div key={item.id} className="bg-[#141414] border border-white/10 rounded-lg p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <strong className="text-white">{item.title}</strong>
                        <span className="text-[#9CA3AF]">{item.subtitle}</span>
                      </div>
                      <span className="font-mono text-[#9CA3AF]">{item.date ? String(item.date).slice(0, 10) : '—'}</span>
                    </div>
                    {item.body && <p className="text-[#CBD5E1] m-0">{item.body}</p>}
                    {Array.isArray(item.attachments) && item.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {item.attachments.map((att) => {
                          const url = signedUrls[att.file_path];
                          if (!url) return null;
                          return (
                            <a
                              key={att.id || att.file_path}
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0A0A0A] border border-white/15 text-[#D4AF37] no-underline"
                            >
                              <span>{att.label || 'Photo'}</span>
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

        {(filter === 'all' || filter === 'equipment') && equipment.length > 0 && (
          <div className="pt-2 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-[#D4AF37]">
              <Cpu className="w-3.5 h-3.5" />
              <span>Registered Equipment ({equipment.length})</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {equipment.map((eq) => (
                <div key={eq.id} className="bg-[#141414] border border-white/10 rounded-lg p-3 text-xs space-y-1">
                  <strong className="text-white block">{eq.equipment_type}</strong>
                  {eq.brand && <span className="text-[#CBD5E1] block">Brand: {eq.brand}</span>}
                  {(eq.model_number || eq.serial_number) && (
                    <span className="text-[#9CA3AF] font-mono text-[11px] block">
                      {eq.model_number || ''} {eq.serial_number ? `• S/N ${eq.serial_number}` : ''}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ADD / EDIT TENANT MODAL */}
      {tenantModalOpen && (
        <div
          className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTenantModalOpen(false);
          }}
        >
          <form
            onSubmit={saveTenant}
            className="w-full max-w-lg bg-[#111111] border border-[#D4AF37]/40 rounded-t-2xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#141414]">
              <h3 className="text-sm font-bold uppercase text-white m-0">
                {editingTenant ? 'Edit Tenant' : 'Add Tenant'}
              </h3>
              <button type="button" onClick={() => setTenantModalOpen(false)} className="text-[#CBD5E1] hover:text-white bg-transparent border-none cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              <div>
                <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Full Name *</label>
                <input
                  required
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                  value={tenantForm.full_name}
                  onChange={(e) => setTenantForm({ ...tenantForm, full_name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Phone</label>
                  <input
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                    value={tenantForm.phone}
                    onChange={(e) => setTenantForm({ ...tenantForm, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Email</label>
                  <input
                    type="email"
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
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
                    <option value="phone" className="bg-[#0A0A0A] text-white">Phone</option>
                    <option value="sms" className="bg-[#0A0A0A] text-white">SMS</option>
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
                    <option value="turnover" className="bg-[#0A0A0A] text-white">Turnover</option>
                    <option value="vacant" className="bg-[#0A0A0A] text-white">Vacant</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Entry Notice Hours</label>
                <input
                  type="number"
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                  value={tenantForm.entry_notice_hours}
                  onChange={(e) => setTenantForm({ ...tenantForm, entry_notice_hours: e.target.value })}
                />
              </div>
              <div>
                <label className="block font-bold uppercase text-[#CBD5E1] mb-1">Access / Pet / Entry Notes</label>
                <textarea
                  rows={2}
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white"
                  value={tenantForm.access_notes}
                  onChange={(e) => setTenantForm({ ...tenantForm, access_notes: e.target.value })}
                />
              </div>
              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#D4AF37]/10 border border-[#D4AF37]/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tenantForm.allow_direct_maintenance_contact}
                  onChange={(e) => setTenantForm({ ...tenantForm, allow_direct_maintenance_contact: e.target.checked })}
                  className="mt-0.5 accent-[#D4AF37]"
                />
                <span className="text-white font-semibold">
                  Direct maintenance contact authorized (dispatch may call/text tenant directly)
                </span>
              </label>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3 border-t border-white/10 bg-[#141414]">
              <button type="button" className="btn-sm" onClick={() => setTenantModalOpen(false)}>Cancel</button>
              <button type="submit" disabled={savingTenant} className="cta-button">
                {savingTenant ? 'Saving...' : 'Save Tenant'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
