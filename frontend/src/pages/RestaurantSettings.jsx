import { useEffect, useState } from 'react';
import api, { DELIVERY_SLABS, errorText, toFormData } from '../api';
import { useToast } from '../context/ToastContext';
import ImagePicker from '../components/ImagePicker';
import MapPicker from '../components/MapPicker';

const t5 = (v) => String(v || '').slice(0, 5);
const MEALS = [['breakfast', '🌅 Breakfast'], ['lunch', '🍛 Lunch'], ['dinner', '🌙 Dinner']];

export default function RestaurantSettings() {
  const [form, setForm] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  useEffect(() => {
    api.get('restaurant/my/')
      .then((res) => setForm(res.data))
      .catch((err) => setError(errorText(err)));
  }, []);

  if (!form) return <p className='empty'>{error || 'Loading restaurant details...'}</p>;

  const change = (e) => {
    const { name, value, type, checked } = e.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  const save = async (e) => {
    e.preventDefault();
    setError('');
    const body = toFormData({
      name: form.name,
      cuisine: form.cuisine,
      address: form.address,
      latitude: form.latitude != null ? Number(Number(form.latitude).toFixed(6)) : '',
      longitude: form.longitude != null ? Number(Number(form.longitude).toFixed(6)) : '',
      fssai_license: form.fssai_license || '',
      opening_time: t5(form.opening_time),
      closing_time: t5(form.closing_time),
      is_open: form.is_open,
      min_order: form.min_order,
      breakfast_start: t5(form.breakfast_start),
      breakfast_end: t5(form.breakfast_end),
      lunch_start: t5(form.lunch_start),
      lunch_end: t5(form.lunch_end),
      dinner_start: t5(form.dinner_start),
      dinner_end: t5(form.dinner_end),
    }, imageFile);
    try {
      const res = await api.patch(`restaurants/${form.id}/`, body);
      setForm(res.data);
      setImageFile(null);
      showToast('Restaurant details & meal timings saved');
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <div className='container profile-page'>
      <h2 className='page-title'>Restaurant Details &amp; Meal Timings</h2>
      {error && <p className='error' style={{ marginBottom: 14 }}>{error}</p>}

      <form onSubmit={save} className='crud-form'>
        <h3>Kitchen Profile</h3>
        <label className='field-label'>Restaurant Name</label>
        <input name='name' value={form.name} onChange={change} required />

        <label className='field-label'>Cuisine</label>
        <input name='cuisine' value={form.cuisine} onChange={change} required />

        <label className='field-label'>Kitchen Address</label>
        <input name='address' value={form.address} onChange={change} required />

        <label className='field-label'>
          Pin Kitchen Location on Map {form.latitude != null ? `(Saved: ${Number(form.latitude).toFixed(4)}, ${Number(form.longitude).toFixed(4)})` : '(Not pinned yet)'}
        </label>
        <MapPicker onPick={({ address, lat, lng }) => setForm((f) => ({
          ...f,
          address: f.address || address,
          latitude: lat,
          longitude: lng,
        }))} />

        <label className='field-label'>FSSAI 14-Digit License</label>
        <input name='fssai_license' maxLength={14} value={form.fssai_license || ''} onChange={change} placeholder='14-digit FSSAI number' />

        <div className='time-row'>
          <div>
            <label className='field-label'>Opening Time</label>
            <input type='time' name='opening_time' value={t5(form.opening_time)} onChange={change} required />
          </div>
          <div>
            <label className='field-label'>Closing Time</label>
            <input type='time' name='closing_time' value={t5(form.closing_time)} onChange={change} required />
          </div>
        </div>

        <label className='field-label'>Minimum Order (Rs.)</label>
        <input type='number' step='0.01' min='0' name='min_order' value={form.min_order} onChange={change} required />

        <div className='slab-box'>
          <b>Delivery Charge Configuration (Distance-based)</b>
          <div className='slab-grid'>
            {DELIVERY_SLABS.map((s) => (
              <div key={s.range} className='slab-row'>
                <span>{s.range}</span>
                <b>{s.charge}</b>
              </div>
            ))}
          </div>
        </div>

        <label className='field-label'>Breakfast, Lunch &amp; Dinner Timings (dishes tagged with a meal slot can be ordered only in that window)</label>
        {MEALS.map(([key, label]) => (
          <div key={key} className='time-row meal-row'>
            <span className='meal-label'>{label}</span>
            <input type='time' name={`${key}_start`} value={t5(form[`${key}_start`])} onChange={change} required />
            <span>to</span>
            <input type='time' name={`${key}_end`} value={t5(form[`${key}_end`])} onChange={change} required />
          </div>
        ))}

        <ImagePicker label='Restaurant Banner Photo' current={form.image} onChange={setImageFile} />

        <label className='check' style={{ marginTop: 8 }}>
          <input type='checkbox' name='is_open' checked={form.is_open} onChange={change} />
          Accepting orders (untick to pause your kitchen immediately)
        </label>

        <div className='form-actions' style={{ marginTop: 10 }}>
          <button type='submit' className='btn'>Save Details &amp; Timings</button>
        </div>
      </form>
    </div>
  );
}
