'use client';

import { useState, useEffect } from 'react';
import { 
  Plus, 
  Edit, 
  Trash2, 
  Loader2,
  X,
  Truck,
  Globe,
  DollarSign,
  Weight,
  Clock,
  ToggleLeft,
  ToggleRight
} from 'lucide-react';

export default function ShippingPage() {
  const [methods, setMethods] = useState([]);
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [itemType, setItemType] = useState('method'); // 'method' or 'zone'
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    type: 'flat_rate',
    cost: 0,
    minimumOrderAmount: 0,
    freeShippingThreshold: '',
    estimatedDeliveryDays: 3,
    isActive: true,
    isDefault: false
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const res = await fetch('/api/shipping');
      const data = await res.json();
      setMethods(data.methods || []);
      setZones(data.zones || []);
    } catch (error) {
      console.error('Error fetching shipping data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const typeParam = itemType === 'zone' ? 'zone' : 'method';
      const res = await fetch(`/api/shipping?type=${typeParam}`, {
        method: editingItem ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          id: editingItem?._id,
          freeShippingThreshold: formData.freeShippingThreshold ? parseFloat(formData.freeShippingThreshold) : null
        })
      });

      if (res.ok) {
        alert(editingItem ? 'Updated successfully!' : 'Created successfully!');
        setShowModal(false);
        resetForm();
        fetchData();
      }
    } catch (error) {
      console.error('Error saving:', error);
    }
  };

  const handleDelete = async (item, type) => {
    if (!confirm('Are you sure?')) return;
    try {
      await fetch(`/api/shipping?type=${type}&id=${item._id}`, { method: 'DELETE' });
      fetchData();
    } catch (error) {
      console.error('Error deleting:', error);
    }
  };

  const handleEdit = (item, type) => {
    setEditingItem(item);
    setItemType(type);
    if (type === 'zone') {
      setFormData({
        name: item.name || '',
        description: item.description || '',
        countries: item.countries || [],
        isActive: item.isActive ?? true
      });
    } else {
      setFormData({
        name: item.name || '',
        description: item.description || '',
        type: item.type || 'flat_rate',
        cost: item.cost || 0,
        minimumOrderAmount: item.minimumOrderAmount || 0,
        freeShippingThreshold: item.freeShippingThreshold || '',
        estimatedDeliveryDays: item.estimatedDeliveryDays || 3,
        isActive: item.isActive ?? true,
        isDefault: item.isDefault || false
      });
    }
    setShowModal(true);
  };

  const resetForm = () => {
    setEditingItem(null);
    setFormData({
      name: '',
      description: '',
      type: 'flat_rate',
      cost: 0,
      minimumOrderAmount: 0,
      freeShippingThreshold: '',
      estimatedDeliveryDays: 3,
      isActive: true,
      isDefault: false
    });
  };

  const toggleActive = async (item, type) => {
    try {
      const typeParam = type === 'zone' ? 'zone' : 'method';
      await fetch(`/api/shipping?type=${typeParam}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item._id, isActive: !item.isActive })
      });
      fetchData();
    } catch (error) {
      console.error('Error toggling:', error);
    }
  };

  const getTypeIcon = (type) => {
    switch (type) {
      case 'flat_rate': return <DollarSign className="w-4 h-4" />;
      case 'free_shipping': return <Truck className="w-4 h-4" />;
      case 'weight_based': return <Weight className="w-4 h-4" />;
      case 'local_pickup': return <Truck className="w-4 h-4" />;
      default: return <DollarSign className="w-4 h-4" />;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-black animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-8">
      <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">
            Logistics & Rates
          </p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Shipping Management</h1>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={() => { setItemType('zone'); resetForm(); setShowModal(true); }}
            className="px-4 py-2 bg-white border border-neutral-200 hover:border-black rounded-xl text-xs font-bold uppercase tracking-wider text-black flex items-center gap-2 transition-colors"
          >
            <Globe className="w-4 h-4" />
            Add Zone
          </button>
          <button 
            onClick={() => { setItemType('method'); resetForm(); setShowModal(true); }}
            className="px-4 py-2 bg-black text-white rounded-xl hover:bg-neutral-800 text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Method
          </button>
        </div>
      </div>

      {/* Shipping Zones */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-6">
        <h2 className="text-sm font-black uppercase tracking-wider text-black mb-4 flex items-center gap-2">
          <Globe className="w-4 h-4" />
          Shipping Zones
        </h2>
        {zones.length === 0 ? (
          <p className="text-neutral-400 text-xs text-center py-8">No shipping zones defined</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {zones.map((zone) => (
              <div key={zone._id} className="border border-neutral-200 hover:border-black transition-colors rounded-2xl p-4">
                <div className="flex items-start justify-between mb-2">
                  <h3 className="font-bold text-black">{zone.name}</h3>
                  <button
                    onClick={() => toggleActive(zone, 'zone')}
                    className={zone.isActive ? 'text-emerald-600' : 'text-neutral-400'}
                  >
                    {zone.isActive ? <ToggleRight className="w-5 h-5" /> : <ToggleLeft className="w-5 h-5" />}
                  </button>
                </div>
                <p className="text-xs text-neutral-500 mb-3">{zone.countries?.join(', ')}</p>
                <div className="flex gap-3">
                  <button 
                    onClick={() => handleEdit(zone, 'zone')}
                    className="text-black hover:underline text-xs font-bold uppercase tracking-wider"
                  >
                    Edit
                  </button>
                  <button 
                    onClick={() => handleDelete(zone, 'zone')}
                    className="text-rose-600 hover:underline text-xs font-bold uppercase tracking-wider"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Shipping Methods */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-6">
        <h2 className="text-sm font-black uppercase tracking-wider text-black mb-4 flex items-center gap-2">
          <Truck className="w-4 h-4" />
          Shipping Methods
        </h2>
        {methods.length === 0 ? (
          <p className="text-neutral-400 text-xs text-center py-8">No shipping methods defined</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-neutral-50 border-b border-neutral-200">
                <tr>
                  <th className="px-4 py-3 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Method</th>
                  <th className="px-4 py-3 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Type</th>
                  <th className="px-4 py-3 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Cost</th>
                  <th className="px-4 py-3 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Min Order</th>
                  <th className="px-4 py-3 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Free Over</th>
                  <th className="px-4 py-3 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Delivery</th>
                  <th className="px-4 py-3 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Status</th>
                  <th className="px-4 py-3 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {methods.map((method) => (
                  <tr key={method._id} className="hover:bg-neutral-50">
                    <td className="px-4 py-4">
                      <div className="font-bold text-black">{method.name}</div>
                      {method.description && (
                        <div className="text-[11px] text-neutral-500">{method.description}</div>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <span className="flex items-center gap-1 capitalize font-medium text-neutral-700">
                        {getTypeIcon(method.type)}
                        {method.type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-4 font-mono font-bold text-black">৳{method.cost}</td>
                    <td className="px-4 py-4 font-mono">৳{method.minimumOrderAmount || 0}</td>
                    <td className="px-4 py-4 font-mono">
                      {method.freeShippingThreshold ? `৳${method.freeShippingThreshold}` : '-'}
                    </td>
                    <td className="px-4 py-4">
                      <span className="flex items-center gap-1 text-neutral-600">
                        <Clock className="w-3.5 h-3.5 text-neutral-400" />
                        {method.estimatedDeliveryDays} days
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <button
                        onClick={() => toggleActive(method, 'method')}
                        className={method.isActive ? 'text-emerald-600' : 'text-neutral-400'}
                      >
                        {method.isActive ? <ToggleRight className="w-5 h-5" /> : <ToggleLeft className="w-5 h-5" />}
                      </button>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex gap-1.5">
                        <button 
                          onClick={() => handleEdit(method, 'method')}
                          className="p-2 text-neutral-600 hover:text-black hover:bg-neutral-100 rounded-lg"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => handleDelete(method, 'method')}
                          className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-xl border border-neutral-200 shadow-2xl">
            <div className="flex items-center justify-between p-6 border-b border-neutral-200">
              <h2 className="text-base font-black uppercase tracking-wider text-black">
                {editingItem ? `Edit ${itemType === 'zone' ? 'Zone' : 'Method'}` : `Add ${itemType === 'zone' ? 'Zone' : 'Method'}`}
              </h2>
              <button onClick={() => setShowModal(false)} className="p-2 hover:bg-neutral-100 rounded-lg">
                <X className="w-4 h-4 text-neutral-600" />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                  {itemType === 'zone' ? 'Zone Name *' : 'Method Name *'}
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-neutral-200 rounded-xl focus:border-black focus:outline-none text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">Description</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-4 py-2 border border-neutral-200 rounded-xl focus:border-black focus:outline-none text-sm"
                />
              </div>

              {itemType === 'zone' ? (
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">Countries (comma separated)</label>
                  <input
                    type="text"
                    value={formData.countries?.join(', ')}
                    onChange={(e) => setFormData({ 
                      ...formData, 
                      countries: e.target.value.split(',').map(c => c.trim()).filter(Boolean)
                    })}
                    className="w-full px-4 py-2 border border-neutral-200 rounded-xl focus:border-black focus:outline-none text-sm"
                    placeholder="Bangladesh, India, USA"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">Method Type</label>
                    <select
                      value={formData.type}
                      onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                      className="w-full px-4 py-2 border border-neutral-200 rounded-xl focus:border-black focus:outline-none text-sm"
                    >
                      <option value="flat_rate">Flat Rate</option>
                      <option value="free_shipping">Free Shipping</option>
                      <option value="weight_based">Weight Based</option>
                      <option value="local_pickup">Local Pickup</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">Shipping Cost (৳)</label>
                      <input
                        type="number"
                        value={formData.cost}
                        onChange={(e) => setFormData({ ...formData, cost: parseFloat(e.target.value) })}
                        className="w-full px-4 py-2 border border-neutral-200 rounded-xl focus:border-black focus:outline-none text-sm"
                        min="0"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">Min Order Amount (৳)</label>
                      <input
                        type="number"
                        value={formData.minimumOrderAmount}
                        onChange={(e) => setFormData({ ...formData, minimumOrderAmount: parseFloat(e.target.value) })}
                        className="w-full px-4 py-2 border border-neutral-200 rounded-xl focus:border-black focus:outline-none text-sm"
                        min="0"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">Free Shipping Threshold (৳)</label>
                      <input
                        type="number"
                        value={formData.freeShippingThreshold}
                        onChange={(e) => setFormData({ ...formData, freeShippingThreshold: e.target.value })}
                        className="w-full px-4 py-2 border border-neutral-200 rounded-xl focus:border-black focus:outline-none text-sm"
                        placeholder="Leave empty to disable"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">Estimated Delivery (days)</label>
                      <input
                        type="number"
                        value={formData.estimatedDeliveryDays}
                        onChange={(e) => setFormData({ ...formData, estimatedDeliveryDays: parseInt(e.target.value) })}
                        className="w-full px-4 py-2 border border-neutral-200 rounded-xl focus:border-black focus:outline-none text-sm"
                        min="1"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="w-4 h-4 accent-black"
                  />
                  <span className="text-xs font-semibold text-neutral-700">Active</span>
                </label>
                {itemType === 'method' && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={formData.isDefault}
                      onChange={(e) => setFormData({ ...formData, isDefault: e.target.checked })}
                      className="w-4 h-4 accent-black"
                    />
                    <span className="text-xs font-semibold text-neutral-700">Default Method</span>
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-neutral-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-5 py-2 border border-neutral-200 rounded-xl hover:bg-neutral-50 text-xs font-bold uppercase tracking-wider text-neutral-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-black text-white rounded-xl hover:bg-neutral-800 text-xs font-bold uppercase tracking-wider"
                >
                  {editingItem ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
