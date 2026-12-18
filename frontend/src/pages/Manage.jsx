import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText, formatTime, toFormData, rows } from '../api';
import { useToast } from '../context/ToastContext';
import ImagePicker from '../components/ImagePicker';

const EMPTY = {
  name: '', cuisine: '', address: '', opening_time: '09:00', closing_time: '22:00', is_open: true,
  delivery_fee: '30', min_order: '100',
  breakfast_start: '07:00', breakfast_end: '11:00', lunch_start: '12:00', lunch_end: '16:00',
  dinner_start: '19:00', dinner_end: '23:00',
};
const t5 = (v) => String(v).slice(0, 5);
const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner']];

export default function Manage() {
  const [restaurants, setRestaurants] = useState([]);
  const [form, setForm] = useState(null); // null = form hidden
  const [imageFile, setImageFile] = useState(null);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  // READ
  const load = () =>
    api.get('restaurants/?all=1&page_size=100')
      .then((res) => setRestaurants(rows(res.data)))
      .catch((err) => setError(errorText(err)));

  useEffect(() => { load(); }, []);

  const openForm = (values) => { setForm(values); setImageFile(null); setError(''); };

  const change = (e) => {
    const { name, value, type, checked } = e.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  // CREATE + UPDATE (sent as FormData because of the image upload)
  const save = async (e) => {
    e.preventDefault();
    setError('');
    const body = toFormData({
      name: form.name,
      cuisine: form.cuisine,
      address: form.address,
      opening_time: String(form.opening_time).slice(0, 5),
      closing_time: String(form.closing_time).slice(0, 5),
      is_open: form.is_open,
      delivery_fee: form.delivery_fee,
      min_order: form.min_order,
      breakfast_start: t5(form.breakfast_start), breakfast_end: t5(form.breakfast_end),
      lunch_start: t5(form.lunch_start), lunch_end: t5(form.lunch_end),
      dinner_start: t5(form.dinner_start), dinner_end: t5(form.dinner_end),
    }, imageFile);
    try {
      if (form.id) await api.patch(`restaurants/${form.id}/`, body);
      else await api.post('restaurants/', body);
      showToast(form.id ? 'Restaurant updated' : 'Restaurant added');
      setForm(null);
      load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  // DELETE
  const remove = async (r) => {
    if (!window.confirm(`Delete "${r.name}" completely? Its dishes and all its past orders will be deleted too.`)) return;
    setError('');
    try {
      await api.delete(`restaurants/${r.id}/`);
      showToast('Restaurant deleted');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <div className='container'>
      <div className='manage-head'>
        <h2 className='page-title'>Manage restaurants</h2>
        <button className='btn' onClick={() => openForm({ ...EMPTY })}>+ Add restaurant</button>
      </div>

      {error && <p className='error' style={{ marginBottom: 16 }}>{error}</p>}

      {form && (
        <form onSubmit={save} className='crud-form'>
          <h3>{form.id ? 'Edit restaurant' : 'New restaurant'}</h3>
          <input name='name' placeholder='Restaurant name' value={form.name} onChange={change} required />
          <input name='cuisine' placeholder='Cuisine (e.g. South Indian)' value={form.cuisine} onChange={change} required />
          <input name='address' placeholder='Address' value={form.address} onChange={change} required />
          <div className='time-row'>
            <div>
              <label className='field-label'>Opening time</label>
              <input type='time' name='opening_time' value={String(form.opening_time).slice(0, 5)} onChange={change} required />
            </div>
            <div>
              <label className='field-label'>Closing time</label>
              <input type='time' name='closing_time' value={String(form.closing_time).slice(0, 5)} onChange={change} required />
            </div>
          </div>
          <div className='time-row'>
            <div>
              <label className='field-label'>Delivery fee (Rs.)</label>
              <input type='number' step='0.01' min='0' name='delivery_fee' value={form.delivery_fee} onChange={change} required />
            </div>
            <div>
              <label className='field-label'>Minimum order (Rs.)</label>
              <input type='number' step='0.01' min='0' name='min_order' value={form.min_order} onChange={change} required />
            </div>
          </div>
          <label className='field-label'>Meal timings (a Breakfast / Lunch / Dinner dish can be ordered only in its slot)</label>
          {MEALS.map(([key, label]) => (
            <div key={key} className='time-row meal-row'>
              <span className='meal-label'>{label}</span>
              <input type='time' name={`${key}_start`} value={t5(form[`${key}_start`])} onChange={change} required />
              <span>to</span>
              <input type='time' name={`${key}_end`} value={t5(form[`${key}_end`])} onChange={change} required />
            </div>
          ))}
          <ImagePicker label='Restaurant image' current={form.image} onChange={setImageFile} />
          <label className='check'>
            <input type='checkbox' name='is_open' checked={form.is_open} onChange={change} /> Accepting orders (untick to switch the restaurant off)
          </label>
          <div className='form-actions'>
            <button type='submit' className='btn'>{form.id ? 'Update' : 'Save'}</button>
            <button type='button' className='btn btn-outline' onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}

      {restaurants.length === 0 && <p className='empty'>No restaurants yet. Click "Add restaurant".</p>}

      {restaurants.map((r) => (
        <div key={r.id} className='manage-row'>
          {r.image
            ? <img className='manage-thumb' src={r.image} alt={r.name} />
            : <div className='manage-thumb thumb-empty'>🍽️</div>}
          <div className='manage-info'>
            <b>{r.name}</b>
            <span className={r.is_open_now ? 'pill open' : 'pill closed'}>
              {r.is_open_now ? 'Open now' : r.is_open ? 'Closed now' : 'Orders off'}
            </span>
            <p className='muted'>{r.cuisine} | {r.address}</p>
            <p className='muted'>🕒 {formatTime(r.opening_time)} - {formatTime(r.closing_time)} | {r.items.length} dishes{r.avg_rating ? ` | ★ ${r.avg_rating} (${r.review_count})` : ''}</p>
            <p className='muted'>🛵 Delivery Rs. {Number(r.delivery_fee)} | Min order Rs. {Number(r.min_order)} | 🌅 {formatTime(r.breakfast_start)}-{formatTime(r.breakfast_end)} · 🍛 {formatTime(r.lunch_start)}-{formatTime(r.lunch_end)} · 🌙 {formatTime(r.dinner_start)}-{formatTime(r.dinner_end)}</p>
          </div>
          <div className='row-actions'>
            <Link to={`/manage/${r.id}`} className='btn'>Menu</Link>
            <button className='btn btn-outline' onClick={() => openForm({ ...r })}>Edit</button>
            <button className='btn btn-danger' onClick={() => remove(r)}>Delete</button>
          </div>
        </div>
      ))}
    </div>
  );
}
