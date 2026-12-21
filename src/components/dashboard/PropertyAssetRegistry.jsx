import { useState, useEffect } from 'react';
import { Home, Wrench, Plus, Pencil, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { toast } from 'sonner';
import { AuditBarcode } from './AuditBarcode';
import { formatPropertyAddress, formatPropertyOption } from '../../utils/propertyLabel';
import { formatDateSafe } from '../../utils/date';

const EQUIPMENT_CATEGORIES = [
  'HVAC & Air Handler',
  'Water Heater',
  'Electrical Panel',
  'Roof & Gutter System',
  'Sump Pump & Drainage',
  'Plumbing Main & Pressure Regulator',
  'Kitchen Appliances',
  'Garage Door & Opener',
  'Whole-House Generator',
  'Other Equipment'
];

const EMPTY_FORM = {
  equipment_type: 'HVAC & Air Handler',
  brand: '',
  model_number: '',
  serial_number: '',
  install_date: '',
  warranty_expiration: '',
  notes: ''
};

export function PropertyAssetRegistry({ properties = [], globalPropertyId }) {
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const [equipmentList, setEquipmentList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      if (globalPropertyId && globalPropertyId !== 'all') {
        setSelectedPropertyId(globalPropertyId);
      } else if (properties.length > 0 && !selectedPropertyId) {
        setSelectedPropertyId(properties[0].id);
      }
    });
    return () => { active = false; };
  }, [properties, globalPropertyId, selectedPropertyId]);

  async function fetchEquipment(propertyId) {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('property_equipment')
        .select('*')
        .eq('property_id', propertyId)
        .order('equipment_type');

      if (error) throw error;
      setEquipmentList(data || []);
    } catch (err) {
      console.error('Error fetching property equipment:', err);
      toast.error('Failed to load equipment registry.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      if (selectedPropertyId) {
        fetchEquipment(selectedPropertyId);
      } else {
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [selectedPropertyId]);

  function openAddModal() {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setShowModal(true);
  }

  function openEditModal(item) {
    setEditingItem(item);
    setForm({
      equipment_type: item.equipment_type || 'HVAC & Air Handler',
      brand: item.brand || '',
      model_number: item.model_number || '',
      serial_number: item.serial_number || '',
      install_date: item.install_date ? item.install_date.slice(0, 10) : '',
      warranty_expiration: item.warranty_expiration ? item.warranty_expiration.slice(0, 10) : '',
      notes: item.notes || ''
    });
    setShowModal(true);
  }

  async function handleSaveEquipment(e) {
    e.preventDefault();
    if (!selectedPropertyId) {
      toast.error('Please select a property first.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        equipment_type: form.equipment_type,
        brand: form.brand.trim() || null,
        model_number: form.model_number.trim() || null,
        serial_number: form.serial_number.trim() || null,
        install_date: form.install_date || null,
        warranty_expiration: form.warranty_expiration || null,
        notes: form.notes.trim() || null
      };

      if (editingItem) {
        const { data, error } = await supabase
          .from('property_equipment')
          .update(payload)
          .eq('id', editingItem.id)
          .select()
          .single();
        if (error) throw error;
        toast.success(`${form.equipment_type} updated!`);
        setEquipmentList(equipmentList.map((it) => (it.id === editingItem.id ? data : it)));
      } else {
        const { data, error } = await supabase
          .from('property_equipment')
          .insert({ ...payload, property_id: selectedPropertyId })
          .select()
          .single();
        if (error) throw error;
        toast.success(`${form.equipment_type} registered successfully!`);
        setEquipmentList([data, ...equipmentList]);
      }

      setShowModal(false);
      setEditingItem(null);
      setForm(EMPTY_FORM);
    } catch (err) {
      console.error('Error saving equipment:', err);
      toast.error(err.message || 'Failed to save equipment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteEquipment(id, name) {
    if (!confirm(`Are you sure you want to remove "${name}" from this property's registry?`)) {
      return;
    }

    try {
      const { error } = await supabase
        .from('property_equipment')
        .delete()
        .eq('id', id);

      if (error) throw error;

      toast.success('Equipment record removed.');
      setEquipmentList(equipmentList.filter((item) => item.id !== id));
    } catch (err) {
      toast.error(err.message || 'Failed to delete equipment.');
    }
  }

  if (properties.length === 0) {
    return (
      <div className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-12 text-center">
        <Home className="w-10 h-10 text-brand-gold mx-auto mb-3 opacity-80" />
        <h3 className="text-xl font-heading font-bold text-white uppercase tracking-wider mb-2">
          No Properties Registered
        </h3>
        <p className="text-[#CBD5E1] text-sm max-w-md mx-auto">
          Add your property above to begin registering critical mechanical equipment and warranty coverage.
        </p>
      </div>
    );
  }

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId) || properties[0];
  const activeWarrantyCount = equipmentList.filter(
    (e) => e.warranty_expiration && new Date(e.warranty_expiration) > new Date()
  ).length;

  return (
    <div className="space-y-8">
      {/* HEADER & PROPERTY SELECTOR */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/10 pb-6">
        <div>
          <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider flex items-center gap-3">
            <span>Property Technical Asset Registry</span>
            <span className="text-xs px-2.5 py-1 bg-brand-gold/10 text-brand-gold border border-brand-gold/30 rounded-full font-mono uppercase tracking-widest">
              Mechanical Specs
            </span>
          </h2>
          <p className="text-sm text-[#CBD5E1] mt-1">
            Central repository of HVAC systems, water heaters, appliances, and warranty expirations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <select
            value={selectedPropertyId}
            onChange={(e) => setSelectedPropertyId(e.target.value)}
            aria-label="Select property for equipment catalog"
            className="bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold"
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {formatPropertyOption(p, true)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={openAddModal}
            className="bg-brand-gold hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase text-xs tracking-wider px-4 py-2.5 rounded-lg transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Register Equipment</span>
          </button>
        </div>
      </div>

      {/* QUICK STATS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#0A0A0A] border border-white/10 p-5 rounded-xl">
          <p className="text-xs uppercase tracking-wider text-[#CBD5E1] font-bold mb-1">Cataloged Systems</p>
          <p className="text-3xl font-number font-bold text-white">{equipmentList.length}</p>
        </div>
        <div className="bg-[#0A0A0A] border border-white/10 p-5 rounded-xl">
          <p className="text-xs uppercase tracking-wider text-[#CBD5E1] font-bold mb-1">Active Manufacturer Warranties</p>
          <p className={`text-3xl font-number font-bold ${activeWarrantyCount > 0 ? 'text-green-400' : 'text-[#9CA3AF]'}`}>
            {activeWarrantyCount}
          </p>
        </div>
        <div className="bg-[#0A0A0A] border border-white/10 p-5 rounded-xl">
          <p className="text-xs uppercase tracking-wider text-[#CBD5E1] font-bold mb-1">Inspecting Service Partner</p>
          <p className="text-base font-bold text-brand-gold mt-1">Nailed It Property Solutions LLC</p>
        </div>
      </div>

      {/* EQUIPMENT CARDS GRID */}
      {loading ? (
        <div className="py-16 text-center">
          <div className="w-8 h-8 border-2 border-brand-gold border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-[#CBD5E1] font-mono text-sm">Querying property mechanical equipment...</p>
        </div>
      ) : equipmentList.length === 0 ? (
        <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-12 text-center">
          <Wrench className="w-10 h-10 text-brand-gold mx-auto mb-3 opacity-80" />
          <h3 className="text-lg font-heading font-bold text-white uppercase tracking-wider mb-2">
            No Equipment Logged for this Property
          </h3>
          <p className="text-[#CBD5E1] text-sm max-w-md mx-auto mb-6">
            Keep track of your HVAC model, water heater age, filter dimensions, and warranty expirations in one central hub.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-6 py-3 rounded-lg hover:opacity-90 transition-all cursor-pointer inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Equipment Item</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {equipmentList.map((item) => {
            const hasWarranty = Boolean(item.warranty_expiration);
            const isWarrantyActive = hasWarranty && new Date(item.warranty_expiration) > new Date();

            return (
              <div
                key={item.id}
                className="bg-[#0A0A0A] border border-white/10 hover:border-white/25 rounded-xl p-6 flex flex-col justify-between transition-all shadow-md group"
              >
                <div>
                  <div className="flex justify-between items-start mb-4 border-b border-white/10 pb-3">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-brand-gold font-mono block mb-1">
                        {item.equipment_type}
                      </span>
                      <h4 className="text-lg font-bold text-white">
                        {item.brand ? `${item.brand} ` : ''}{item.model_number || 'Standard Unit'}
                      </h4>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="text-[#CBD5E1] hover:text-brand-gold p-1.5 transition-colors cursor-pointer"
                        title="Edit equipment"
                        aria-label="Edit equipment"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteEquipment(item.id, item.equipment_type)}
                        className="text-[#CBD5E1] hover:text-red-400 p-1.5 transition-colors cursor-pointer"
                        title="Remove from registry"
                        aria-label="Remove equipment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs text-[#CBD5E1] mb-4">
                    {item.serial_number && (
                      <div className="flex justify-between">
                        <span>Serial Number:</span>
                        <span className="font-mono text-white font-medium">{item.serial_number}</span>
                      </div>
                    )}
                    {item.install_date && (
                      <div className="flex justify-between">
                        <span>Install Date:</span>
                        <span className="text-white font-number">{formatDateSafe(item.install_date)}</span>
                      </div>
                    )}
                    {item.notes && (
                      <div className="pt-2 border-t border-white/10 text-[11px] text-[#e2e8f0] italic">
                        &quot;{item.notes}&quot;
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10">
                  {hasWarranty ? (
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-[#CBD5E1]">Warranty Status:</span>
                      <span
                        className={`font-bold flex items-center gap-1 px-2 py-0.5 rounded-full ${
                          isWarrantyActive
                            ? 'text-green-400 bg-green-950/40 border border-green-800/40'
                            : 'text-red-400 bg-red-950/40 border border-red-800/40'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${isWarrantyActive ? 'bg-green-400' : 'bg-red-400'}`}></span>
                        {isWarrantyActive ? 'Active Warranty' : 'Expired'}
                      </span>
                    </div>
                  ) : (
                    <div className="flex justify-between items-center text-xs text-[#9CA3AF]">
                      <span>Warranty:</span>
                      <span>Not Registered</span>
                    </div>
                  )}

                  <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between">
                    <span className="text-[10px] font-mono text-[#9CA3AF]">
                      EQ #{item.id.slice(0, 8).toUpperCase()}
                    </span>
                    <AuditBarcode value={`EQ-${item.id.slice(0, 8).toUpperCase()}`} dark className="h-4" showText={false} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL: ADD / EDIT EQUIPMENT */}
      {showModal && (
        <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-start justify-center pt-20 sm:pt-24 p-4 overflow-y-auto">
          <div className="bg-[#111111] border border-white/20 rounded-2xl max-w-lg w-full p-6 md:p-8 shadow-2xl space-y-6 mb-8 text-white relative max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-white/10 pb-4">
              <div>
                <h3 className="text-xl font-heading font-bold uppercase tracking-wider text-white">
                  {editingItem ? 'Edit Equipment Asset' : 'Register Equipment Asset'}
                </h3>
                <p className="text-xs text-[#CBD5E1] mt-0.5">
                  {formatPropertyAddress(selectedProperty)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-[#CBD5E1] hover:text-white text-lg cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveEquipment} className="space-y-4">
              <div>
                <label className="block text-xs uppercase font-bold text-[#CBD5E1] mb-1">Equipment Category</label>
                <select
                  value={form.equipment_type}
                  onChange={(e) => setForm({ ...form, equipment_type: e.target.value })}
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold"
                  required
                >
                  {EQUIPMENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase font-bold text-[#CBD5E1] mb-1">Brand / Manufacturer</label>
                  <input
                    type="text"
                    placeholder="e.g. Carrier, Rheem, Square D"
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase font-bold text-[#CBD5E1] mb-1">Model #</label>
                  <input
                    type="text"
                    placeholder="e.g. Performance 16 SEER"
                    value={form.model_number}
                    onChange={(e) => setForm({ ...form, model_number: e.target.value })}
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs uppercase font-bold text-[#CBD5E1] mb-1">Serial Number</label>
                <input
                  type="text"
                  placeholder="e.g. SN-84920492"
                  value={form.serial_number}
                  onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white font-mono placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase font-bold text-[#CBD5E1] mb-1">Installation Date</label>
                  <input
                    type="date"
                    value={form.install_date}
                    onChange={(e) => setForm({ ...form, install_date: e.target.value })}
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase font-bold text-[#CBD5E1] mb-1">Warranty Expiration</label>
                  <input
                    type="date"
                    value={form.warranty_expiration}
                    onChange={(e) => setForm({ ...form, warranty_expiration: e.target.value })}
                    className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold [color-scheme:dark]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs uppercase font-bold text-[#CBD5E1] mb-1">Maintenance Notes &amp; Filter Specs</label>
                <textarea
                  rows="3"
                  placeholder="e.g. Filter size 16x25x1 (MERV 11). Last checked in Oct."
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                ></textarea>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-lg text-xs font-bold uppercase text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase text-xs tracking-wider px-6 py-2.5 rounded-lg hover:opacity-90 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Saving...' : editingItem ? 'Update Equipment' : 'Save to Registry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
