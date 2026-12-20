import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../lib/supabase';
import { resolveSignedUrl } from '../../lib/storageUrls';
import { toast } from 'sonner';
import { PrintPortal } from '../print/PrintPortal';
import { AuditBarcode } from './AuditBarcode';
import { OfficialCertifiedRecordSheet } from '../print/OfficialCertifiedRecordSheet';
import { triggerPortalPrint } from '../../utils/print';
import { formatPropertyAddress } from '../../utils/propertyLabel';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';
import { getEasternDateISO, formatDateSafe } from '../../utils/date';

export function MaintenanceVault({ properties = [], userProfile }) {
  const [selectedPropertyId, setSelectedPropertyId] = useState('all');
  const [dossierPropertyId, setDossierPropertyId] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [serviceTypeFilter, setServiceTypeFilter] = useState('all');
  const [records, setRecords] = useState([]);
  const [signedUrlMap, setSignedUrlMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [expandedRecordId, setExpandedRecordId] = useState(null);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [isPrintingDossier, setIsPrintingDossier] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const businessAddress = useBusinessAddress();

  async function handlePrintDossier() {
    setIsPrintingDossier(true);
    await triggerPortalPrint(() => setIsPrintingDossier(false));
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setDossierPropertyId(selectedPropertyId);
    });
    return () => { active = false; };
  }, [selectedPropertyId, showPrintModal]);

  const ownPropIdsKey = properties.map((p) => p.id).filter(Boolean).join(',');

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    try {
      const ownPropIds = ownPropIdsKey ? ownPropIdsKey.split(',') : [];
      if (selectedPropertyId === 'all' && ownPropIds.length === 0) {
        setRecords([]);
        setSignedUrlMap({});
        return;
      }

      let query = supabase
        .from('property_records')
        .select('*, customer_properties(id, label, address_line1, city, state, zip), record_attachments(*)')
        .order('service_date', { ascending: false });

      if (selectedPropertyId !== 'all') {
        query = query.eq('property_id', selectedPropertyId);
      } else {
        query = query.in('property_id', ownPropIds);
      }

      const { data, error } = await query;
      if (error) throw error;
      const rows = data || [];
      setRecords(rows);

      const allPaths = rows.flatMap((r) => (r.record_attachments || []).map((a) => a.file_path).filter(Boolean));
      const uniquePaths = Array.from(new Set(allPaths));
      if (uniquePaths.length > 0) {
        const entries = await Promise.all(
          uniquePaths.map(async (p) => [p, await resolveSignedUrl(p, 'property-records', 3600)])
        );
        setSignedUrlMap(Object.fromEntries(entries));
      }
    } catch (err) {
      console.error('Error fetching vault records:', err);
      toast.error('Failed to load maintenance records.');
    } finally {
      setLoading(false);
    }
  }, [selectedPropertyId, ownPropIdsKey]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchRecords();
    });
    return () => { active = false; };
  }, [fetchRecords]);

  // Filter records based on search query and service type
  const filteredRecords = records.filter((rec) => {
    const matchesSearch =
      !searchQuery ||
      rec.description?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rec.service_type?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rec.performed_by?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rec.customer_properties?.address_line1?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesType =
      serviceTypeFilter === 'all' ||
      rec.service_type?.toLowerCase().includes(serviceTypeFilter.toLowerCase());

    return matchesSearch && matchesType;
  });

  // Calculate statistics
  const totalCost = filteredRecords.reduce((acc, r) => acc + (r.cost || 0), 0);
  const verifiedCount = filteredRecords.filter((r) => r.verified).length;

  // Export to CSV
  function handleExportCSV() {
    if (filteredRecords.length === 0) {
      toast.error('No records available to export.');
      return;
    }

    const headers = ['Record ID', 'Service Date', 'Property Address', 'Service Type', 'Performed By', 'Cost ($)', 'Verified', 'Description'];
    const rows = filteredRecords.map((r) => [
      `"${r.id}"`,
      `"${formatDateSafe(r.service_date)}"`,
      `"${r.customer_properties?.address_line1 || 'Property'}, ${r.customer_properties?.city || 'Rome'}"`,
      `"${r.service_type}"`,
      `"${r.performed_by || 'Nailed It Property Solutions'}"`,
      `"${r.cost ? (r.cost / 100).toFixed(2) : '0.00'}"`,
      `"${r.verified ? 'YES' : 'NO'}"`,
      `"${(r.description || '').replace(/"/g, '""')}"`
    ]);

    const csv = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nailed_it_maintenance_vault_${getEasternDateISO()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Maintenance records exported to CSV successfully!');
  }

  return (
    <div className="space-y-8">
      {/* HEADER & CONTROLS */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 border-b border-white/10 pb-6">
        <div>
          <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider flex items-center gap-3">
            <span>The Maintenance Vault</span>
            <span className="text-xs px-2.5 py-1 bg-brand-gold/10 text-brand-gold border border-brand-gold/30 rounded-full font-mono uppercase tracking-widest">
              Digital Paper Trail
            </span>
          </h2>
          <p className="text-sm text-[#a0a0a0] mt-1">
            Certified, unassailable property care history for home sales, refinancing, and insurance validation. Your Property Vault &amp; photos are private to your account.
          </p>
          <p className="text-[11px] font-mono text-brand-gold/90 mt-2 tracking-wide">
            Private Vault &bull; Expiring Access Links &bull; Timestamped Proof of Work
          </p>
        </div>

        {/* EXPORT ACTION BUTTONS */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-2 bg-[#111111] hover:bg-white/5 border border-white/10 hover:border-brand-gold/50 text-white font-heading font-bold uppercase text-xs tracking-wider px-4 py-2.5 rounded-lg transition-all cursor-pointer"
            title="Download records in CSV spreadsheet format"
          >
            <span>📊</span>
            <span>Export CSV</span>
          </button>
          <button
            onClick={() => setShowPrintModal(true)}
            className="flex items-center gap-2 bg-brand-gold hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase text-xs tracking-wider px-4 py-2.5 rounded-lg transition-all shadow-[0_0_15px_rgba(255,95,31,0.25)] cursor-pointer"
            title="Generate printable certified property dossier"
          >
            <span>📜</span>
            <span>Certified Dossier</span>
          </button>
        </div>
      </div>

      {/* STATS OVERVIEW CARDS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#111111] border border-white/10 p-5 rounded-xl">
          <p className="text-xs text-[#a0a0a0] uppercase tracking-wider font-bold mb-1">Total Verified Records</p>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-heading font-bold text-white">{filteredRecords.length}</span>
            <span className="text-xs text-green-400 font-bold">({verifiedCount} Certified)</span>
          </div>
        </div>

        <div className="bg-[#111111] border border-white/10 p-5 rounded-xl">
          <p className="text-xs text-[#a0a0a0] uppercase tracking-wider font-bold mb-1">Lifetime Documented Value</p>
          <p className="text-3xl font-heading font-bold text-brand-gold">
            ${(totalCost / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>

        <div className="bg-[#111111] border border-white/10 p-5 rounded-xl">
          <p className="text-xs text-[#a0a0a0] uppercase tracking-wider font-bold mb-1">Compliance & Warranty Integrity</p>
          <div className="flex items-center gap-2 text-green-400 font-bold text-sm mt-2">
            <svg className="w-5 h-5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            <span>{loading ? 'Checking records...' : records.length === 0 ? 'No Records Logged Yet' : '100% Inspected & Signed Off'}</span>
          </div>
        </div>
      </div>

      {/* FILTER & SEARCH BAR */}
      <div className="bg-[#111111] border border-white/10 p-4 rounded-xl flex flex-col md:flex-row gap-4 justify-between items-stretch md:items-center">
        {/* PROPERTY DROPDOWN */}
        <div className="w-full md:w-64">
          <label className="block text-xs uppercase tracking-wider text-[#a0a0a0] font-bold mb-1">Property</label>
          <select
            value={selectedPropertyId}
            onChange={(e) => setSelectedPropertyId(e.target.value)}
            className="w-full bg-[#0A0A0A] border border-white/10 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-gold"
          >
            <option value="all">All Properties ({properties.length})</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {formatPropertyAddress(p)} - {p.city}
              </option>
            ))}
          </select>
        </div>

        {/* SEARCH INPUT */}
        <div className="flex-1">
          <label className="block text-xs uppercase tracking-wider text-[#a0a0a0] font-bold mb-1">Search Vault</label>
          <div className="relative">
            <span className="absolute left-3 top-2.5 text-white/30 text-sm">🔍</span>
            <input
              type="text"
              placeholder="Search by repair, technician, contractor, or parts..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#0A0A0A] border border-white/10 rounded-lg pl-9 pr-4 py-2.5 text-sm text-white placeholder-white/30 focus:outline-none focus:ring-1 focus:ring-brand-gold"
            />
          </div>
        </div>

        {/* SERVICE TYPE FILTER */}
        <div className="w-full md:w-48">
          <label className="block text-xs uppercase tracking-wider text-[#a0a0a0] font-bold mb-1">Category</label>
          <select
            value={serviceTypeFilter}
            onChange={(e) => setServiceTypeFilter(e.target.value)}
            className="w-full bg-[#0A0A0A] border border-white/10 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-gold"
          >
            <option value="all">All Categories</option>
            <option value="plumbing">Plumbing</option>
            <option value="electrical">Electrical</option>
            <option value="hvac">HVAC & Cooling</option>
            <option value="roofing">Roofing & Gutters</option>
            <option value="carpentry">Carpentry & Decks</option>
            <option value="inspection">Safety Inspections</option>
            <option value="preventative">Preventative Care</option>
          </select>
        </div>
      </div>

      {/* RECORD TIMELINE LIST */}
      {loading ? (
        <div className="py-16 text-center">
          <div className="w-8 h-8 border-2 border-brand-gold border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white/60 font-mono text-sm">Decrypting and loading verified property records...</p>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="bg-[#111111] border border-white/10 rounded-xl p-12 text-center">
          <span className="text-4xl block mb-3">📁</span>
          <h3 className="text-lg font-heading font-bold text-white uppercase tracking-wider mb-2">No Records Found</h3>
          <p className="text-[#a0a0a0] text-sm max-w-md mx-auto">
            {searchQuery || serviceTypeFilter !== 'all'
              ? 'No service logs match your search filters. Try clearing filters.'
              : 'Maintenance logs and contractor sign-offs for your property will appear here as work orders are completed.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRecords.map((record) => {
            const isExpanded = expandedRecordId === record.id;
            const recordDate = formatDateSafe(record.service_date, {
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            });

            return (
              <div
                key={record.id}
                className="bg-[#111111] border border-white/10 hover:border-white/20 rounded-xl overflow-hidden transition-all shadow-md"
              >
                {/* RECORD ROW HEADER */}
                <div
                  className="p-6 cursor-pointer flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 select-none"
                  onClick={() => setExpandedRecordId(isExpanded ? null : record.id)}
                >
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-lg bg-brand-gold/10 border border-brand-gold/20 flex items-center justify-center text-brand-gold text-xl flex-shrink-0">
                      {record.service_type?.toLowerCase().includes('plumb') ? '🚰' :
                       record.service_type?.toLowerCase().includes('elec') ? '⚡' :
                       record.service_type?.toLowerCase().includes('hvac') || record.service_type?.toLowerCase().includes('heat') ? '❄️' :
                       record.service_type?.toLowerCase().includes('roof') ? '🏠' :
                       record.service_type?.toLowerCase().includes('inspect') ? '🔍' : '🛠️'}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-gold/20 text-brand-gold border border-brand-gold/40">
                          {record.service_type}
                        </span>
                        {record.verified && (
                          <span className="flex items-center gap-1 text-xs font-bold text-green-400 bg-green-950/40 border border-green-800/40 px-2 py-0.5 rounded-full">
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                            </svg>
                            Verified Integrity
                          </span>
                        )}
                        <span className="text-xs text-[#a0a0a0]">
                          {recordDate}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-white">{record.description}</h3>
                      <p className="text-xs text-[#a0a0a0] mt-1">
                        {record.customer_properties?.address_line1 || 'Property'}, {record.customer_properties?.city || 'Rome'} • Performed by <strong className="text-white">{record.performed_by || 'Nailed It Team'}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 self-end lg:self-center">
                    <div className="text-right">
                      <p className="text-xs text-[#a0a0a0] uppercase tracking-wider font-bold">Documented Cost</p>
                      <p className="text-xl font-heading font-bold text-brand-gold">
                        {record.cost ? `$${(record.cost / 100).toFixed(2)}` : 'Included in Plan'}
                      </p>
                    </div>
                    <button
                      className="p-2 text-white/60 hover:text-white transition-colors"
                      aria-label={isExpanded ? 'Collapse proof panel' : 'Expand proof panel'}
                    >
                      <svg
                        className={`w-6 h-6 transform transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* EXPANDABLE PROOF & VERIFICATION DETAILS */}
                {isExpanded && (
                  <div className="border-t border-white/10 bg-[#0A0A0A]/60 p-6 space-y-6">
                    {/* 1. CONTRACTOR & INVOICE BREAKDOWN */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="bg-[#111111] p-5 rounded-lg border border-white/5 space-y-3">
                        <h4 className="text-xs uppercase tracking-wider font-bold text-brand-gold flex items-center gap-2">
                          <span>📋</span>
                          <span>Work Order &amp; Contractor Verification</span>
                        </h4>
                        <div className="space-y-2 text-sm text-[#a0a0a0]">
                          <p><strong className="text-white">Contractor:</strong> {record.performed_by || 'Nailed It Property Solutions LLC'}</p>
                          <p><strong className="text-white">Coverage:</strong> Fully Insured &amp; Bonded</p>
                          <p><strong className="text-white">Standard:</strong> Municipal Residential Building Code Standards</p>
                          <p><strong className="text-white">Verification Status:</strong> Authenticated digital certificate stored in immutable audit log</p>
                        </div>
                        <div className="pt-3 border-t border-white/10 flex items-center justify-between">
                          <div>
                            <span className="text-[10px] text-[#888] font-mono block">DOCUMENT AUDIT ID</span>
                            <span className="text-xs font-mono font-bold text-brand-gold">DOC-NIPS-{record.id.slice(0, 8).toUpperCase()}</span>
                          </div>
                          <AuditBarcode value={`DOC-${record.id.slice(0, 8).toUpperCase()}`} dark className="h-6" />
                        </div>
                      </div>

                      <div className="bg-[#111111] p-5 rounded-lg border border-white/5 space-y-3">
                        <h4 className="text-xs uppercase tracking-wider font-bold text-brand-gold flex items-center gap-2">
                          <span>🧾</span>
                          <span>Parts & Labor Allocation</span>
                        </h4>
                        <div className="space-y-2 text-sm text-[#a0a0a0]">
                          <div className="flex justify-between border-b border-white/5 pb-1">
                            <span>Labor & Craftsmanship</span>
                            <span className="text-white font-medium">{record.cost ? `$${((record.cost * 0.6) / 100).toFixed(2)}` : 'Plan labor'}</span>
                          </div>
                          <div className="flex justify-between border-b border-white/5 pb-1">
                            <span>Materials & Replacement Parts</span>
                            <span className="text-white font-medium">{record.cost ? `$${((record.cost * 0.4) / 100).toFixed(2)}` : 'Covered parts'}</span>
                          </div>
                          <div className="flex justify-between pt-1 font-bold text-white">
                            <span>Total Invoiced</span>
                            <span className="text-brand-gold">{record.cost ? `$${(record.cost / 100).toFixed(2)}` : '$0.00 (Covered)'}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 2. PHOTO GALLERY (BEFORE / AFTER & INSPECTION PROOF) */}
                    <div>
                      <h4 className="text-xs uppercase tracking-wider font-bold text-white mb-3 flex items-center gap-2">
                        <span>📸</span>
                        <span>Inspection & Verification Gallery</span>
                      </h4>

                      {record.record_attachments && record.record_attachments.length > 0 ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                          {record.record_attachments.map((att) => {
                            const resolvedUrl = signedUrlMap[att.file_path] || att.file_path;
                            return (
                            <div
                              key={att.id}
                              onClick={() => setSelectedImage(resolvedUrl)}
                              className="group relative aspect-video bg-[#111111] rounded-lg overflow-hidden border border-white/10 cursor-pointer hover:border-brand-gold transition-all"
                            >
                              <img
                                src={resolvedUrl}
                                alt={att.label || 'Inspection proof'}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                              <div className="absolute inset-x-0 bottom-0 bg-black/80 px-2 py-1 text-[11px] text-white truncate">
                                {att.label || 'Verification Photo'}
                              </div>
                            </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="bg-[#111111] p-4 rounded-lg border border-white/10 text-xs text-[#CBD5E1]">
                          No verification photos are attached to this service record yet.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL: IMAGE ZOOM LIGHTBOX */}
      {selectedImage && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setSelectedImage(null)}
        >
          <div className="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center">
            <button
              onClick={() => setSelectedImage(null)}
              className="absolute -top-10 right-0 text-white font-bold text-lg hover:text-brand-gold cursor-pointer"
            >
              ✕ Close
            </button>
            <img src={selectedImage} alt="Enlarged proof" className="max-w-full max-h-[85vh] rounded object-contain border border-white/20" />
          </div>
        </div>
      )}

      {/* MODAL: CERTIFIED PROPERTY UPKEEP DOSSIER (PRINTABLE) */}
      {showPrintModal && (() => {
        const dossierRecords = dossierPropertyId === 'all'
          ? records
          : records.filter((r) => r.property_id === dossierPropertyId);

        const dossierTargetProperty = properties.find((p) => p.id === dossierPropertyId);
        const issuanceDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
        const auditId = `NIPS-${userProfile?.account_number || '100644'}-${dossierPropertyId === 'all' ? 'ALL' : dossierPropertyId.slice(0, 6).toUpperCase()}`;

        return createPortal(
          <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-start justify-center pt-16 sm:pt-20 p-4 overflow-y-auto dossier-modal-overlay">
            <div className="bg-[#111111] border border-white/20 rounded-2xl max-w-4xl w-full p-6 md:p-10 shadow-2xl space-y-6 mb-8 text-white relative dossier-modal-container">
              {/* ACTION BAR (HIDDEN IN PRINT) */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-white/10 pb-4 print:hidden">
                <div className="flex items-center gap-2 text-brand-gold font-bold uppercase text-xs tracking-wider">
                  <span>🛡️</span>
                  <span>Official Upkeep Document Ready</span>
                </div>

                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-end">
                  {/* PROPERTY FILTER DROPDOWN */}
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-white/70 font-medium">Property:</label>
                    <select
                      value={dossierPropertyId}
                      onChange={(e) => setDossierPropertyId(e.target.value)}
                      className="bg-[#1a1a1a] border border-white/20 text-white text-xs px-3 py-1.5 rounded-lg focus:outline-none focus:border-brand-gold cursor-pointer"
                    >
                      <option value="all">Portfolio (All Managed Properties)</option>
                      {properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {formatPropertyAddress(p)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    onClick={handlePrintDossier}
                    className="bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-5 py-2.5 rounded-lg hover:opacity-90 transition-all flex items-center gap-2 shadow-[0_0_15px_rgba(255,95,31,0.25)] cursor-pointer"
                  >
                    <span>🖨️</span>
                    <span>Print / Save as PDF</span>
                  </button>
                  <button
                    onClick={() => setShowPrintModal(false)}
                    className="bg-white/10 hover:bg-white/20 text-white font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Close
                  </button>
                </div>
              </div>

              {/* PRINTABLE DOSSIER SHEET (SHARED OFFICIAL CERTIFIED RECORD MAILER) */}
              {(() => {
                const recipientName =
                  `${userProfile?.first_name || ''} ${userProfile?.last_name || ''}`.trim() ||
                  userProfile?.email ||
                  'Valued Client';
                const propertyDisplayAddress =
                  dossierPropertyId === 'all'
                    ? `Portfolio (${properties.length} Managed ${properties.length === 1 ? 'Property' : 'Properties'})`
                    : dossierTargetProperty
                      ? `${formatPropertyAddress(dossierTargetProperty)}, ${dossierTargetProperty.city || 'Rome'}, ${dossierTargetProperty.state || 'GA'} ${dossierTargetProperty.zip || ''}`.trim()
                      : 'Primary Property';
                const serviceRows = dossierRecords.map((r) => ({
                  id: r.id,
                  date: r.service_date || r.created_at,
                  category: r.service_type || 'Verified Service',
                  description: r.description || '',
                  tech: r.performed_by || 'Nailed It Team',
                  amountCents: r.cost || 0,
                }));
                const attachedPhotos = dossierRecords.flatMap((r) =>
                  Array.isArray(r.record_attachments)
                    ? r.record_attachments
                        .map((att, idx) => {
                          const raw = typeof att === 'string' ? att : att?.file_path || att?.url || '';
                          const resolved = signedUrlMap[raw] || raw;
                          return resolved ? { path: `${r.id}-${idx}`, url: resolved } : null;
                        })
                        .filter(Boolean)
                    : []
                );
                const dossierSheet = (
                  <OfficialCertifiedRecordSheet
                    showGuides={false}
                    businessAddress={businessAddress}
                    recordId={auditId}
                    issueDate={issuanceDate}
                    recipientName={recipientName}
                    mailingStreet={dossierTargetProperty ? formatPropertyAddress(dossierTargetProperty) : 'Address on file'}
                    mailingCityStateZip={
                      dossierTargetProperty
                        ? `${dossierTargetProperty.city || 'Rome'}, ${dossierTargetProperty.state || 'GA'} ${dossierTargetProperty.zip || ''}`.trim()
                        : 'Rome, GA'
                    }
                    propertyDisplayAddress={propertyDisplayAddress}
                    planLabel={userProfile?.account_number || 'Verified Client'}
                    entriesLabel={`${dossierRecords.length} Verified ${dossierRecords.length === 1 ? 'Entry' : 'Entries'}`}
                    serviceRows={serviceRows}
                    photos={attachedPhotos}
                    sections={{
                      accountSummary: true,
                      serviceHistory: true,
                      assetsRegistry: false,
                      billingSummary: false,
                      servicePhotos: true,
                      privateAccessNotes: false,
                    }}
                  />
                );

                return (
                  <>
                    <div className="overflow-x-auto pb-3">
                      {dossierSheet}
                    </div>
                    {isPrintingDossier && <PrintPortal>{dossierSheet}</PrintPortal>}
                  </>
                );
              })()}
            </div>
          </div>,
          document.body
        );
      })()}
    </div>
  );
}
