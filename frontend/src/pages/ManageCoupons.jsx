import { useEffect, useState } from 'react';
import api, { errorText, rows } from '../api';
import { useToast } from '../context/ToastContext';

const EMPTY = { code: '', description: '', discount_type: 'PERCENT', value: '', max_discount: '', min_order: '0', valid_until: '', is_active: true };

export default function ManageCoupons() {
  const [coupons, setCoupons] = useState([]);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  const load = () => api.get('coupons/').then((res) => setCoupons(rows(res.data))).catch((err) => setError(errorText(err)));
  useEffect(() => { load(); }, []);

  const change = (e) => {
    const { name, value, type, checked } = e.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  const save = async (e) => {
    e.preventDefault();
    setError('');
    const body = {
      ...form,
      max_discount: form.max_discount === '' || form.discount_type === 'FLAT' ? null : form.max_discount,
      valid_until: form.valid_until || null,
    };
    try {
      if (form.id) await api.patch(`coupons/${form.id}/`, body);
      else await api.post('coupons/', body);
      showToast(form.id ? 'Coupon updated' : 'Coupon added');
      setForm(null);
      load();
    } catch (err) { setError(errorText(err)); }
  };

  const remove = async (c) => {
    if (!window.confirm(`Delete coupon ${c.code}?`)) return;
    await api.delete(`coupons/${c.id}/`);
    showToast('Coupon deleted');
    load();
  };

  const describe = (c) =>
    `${c.discount_type === 'PERCENT' ? `${Number(c.value)}% off${c.max_discount ? ` (max Rs. ${Number(c.max_discount)})` : ''}` : `Rs. ${Number(c.value)} off`}`
    + ` · min order Rs. ${Number(c.min_order)}${c.valid_until ? ` · valid till ${c.valid_until}` : ''}`;

  return (
    <div className='container'>
      <div className='manage-head'>
        <h2 className='page-title'>Coupons</h2>
        <button className='btn' onClick={() => { setForm({ ...EMPTY }); setError(''); }}>+ Add coupon</button>
      </div>
      <p className='muted' style={{ marginBottom: 12 }}>Delivery fee and minimum order amount are set per restaurant (Restaurants → Edit).</p>
      {error && <p className='error' style={{ marginBottom: 16 }}>{error}</p>}

      {form && (
        <form onSubmit={save} className='crud-form'>
          <h3>{form.id ? 'Edit coupon' : 'New coupon'}</h3>
          <input name='code' placeholder='Code (e.g. WELCOME10)' value={form.code} onChange={change} required style={{ textTransform: 'uppercase' }} />
          <input name='description' placeholder='Short description (shown to customers)' value={form.description} onChange={change} />
          <div className='time-row'>
            <div>
              <label className='field-label'>Type</label>
              <select className='co-input' name='discount_type' value={form.discount_type} onChange={change}>
                <option value='PERCENT'>Percent off (%)</option>
                <option value='FLAT'>Flat amount off (Rs.)</option>
              </select>
            </div>
            <div>
              <label className='field-label'>{form.discount_type === 'PERCENT' ? 'Percent' : 'Amount (Rs.)'}</label>
              <input type='number' step='0.01' min='1' name='value' value={form.value} onChange={change} required />
            </div>
          </div>
          <div className='time-row'>
            <div>
              <label className='field-label'>Minimum food total (Rs.)</label>
              <input type='number' step='0.01' min='0' name='min_order' value={form.min_order} onChange={change} required />
            </div>
            {form.discount_type === 'PERCENT' && (
              <div>
                <label className='field-label'>Maximum discount (Rs., optional)</label>
                <input type='number' step='0.01' min='0' name='max_discount' value={form.max_discount ?? ''} onChange={change} />
              </div>
            )}
            <div>
              <label className='field-label'>Valid until (optional)</label>
              <input type='date' name='valid_until' value={form.valid_until || ''} onChange={change} />
            </div>
          </div>
          <label className='check'><input type='checkbox' name='is_active' checked={form.is_active} onChange={change} /> Active</label>
          <div className='form-actions'>
            <button type='submit' className='btn'>{form.id ? 'Update' : 'Save'}</button>
            <button type='button' className='btn btn-outline' onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}

      {coupons.length === 0 && <p className='empty'>No coupons yet.</p>}
      {coupons.map((c) => (
        <div key={c.id} className='manage-row'>
          <div className='coupon-code'>{c.code}</div>
          <div className='manage-info'>
            <b>{c.description || 'Discount coupon'}</b>
            <span className={c.is_active ? 'pill open' : 'pill closed'}>{c.is_active ? 'Active' : 'Off'}</span>
            <p className='muted'>{describe(c)}</p>
          </div>
          <div className='row-actions'>
            <button className='btn btn-outline' onClick={() => { setForm({ ...c }); setError(''); }}>Edit</button>
            <button className='btn btn-danger' onClick={() => remove(c)}>Delete</button>
          </div>
        </div>
      ))}
    </div>
  );
}
