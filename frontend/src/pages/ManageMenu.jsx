import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorText, toFormData } from '../api';
import { useToast } from '../context/ToastContext';
import ImagePicker from '../components/ImagePicker';

const EMPTY = { category: '', name: '', description: '', price: '', is_veg: true, is_available: true, meal: 'ALL' };
const MEAL_OPTIONS = [['ALL', 'All day'], ['BREAKFAST', 'Breakfast'], ['LUNCH', 'Lunch'], ['DINNER', 'Dinner']];

export default function ManageMenu() {
  const { id } = useParams();
  const [restaurant, setRestaurant] = useState(null);
  const [hidden, setHidden] = useState([]); // deleted (hidden) dishes that can be restored
  const [form, setForm] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  // READ
  const load = () => {
    api.get(`menu-items/?deleted=1&restaurant=${id}`).then((res) => setHidden(res.data)).catch(() => {});
    return api.get(`restaurants/${id}/`)
      .then((res) => setRestaurant(res.data))
      .catch((err) => setError(errorText(err)));
  };

  useEffect(() => { load(); }, [id]);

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
      restaurant: Number(id),
      category: form.category.trim() || 'Main Course',
      name: form.name,
      description: form.description,
      price: form.price,
      is_veg: form.is_veg,
      is_available: form.is_available,
      meal: form.meal,
    }, imageFile);
    try {
      if (form.id) await api.patch(`menu-items/${form.id}/`, body);
      else await api.post('menu-items/', body);
      showToast(form.id ? 'Dish updated' : 'Dish added');
      setForm(null);
      load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  // DELETE
  const remove = async (item) => {
    if (!window.confirm(`Delete "${item.name}"? Only this dish is removed from the menu (you can restore it later). The restaurant is not affected.`)) return;
    setError('');
    try {
      await api.delete(`menu-items/${item.id}/`);
      showToast('Dish deleted (you can restore it below)');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  // bring a deleted dish back
  const restore = async (item) => {
    try {
      await api.post(`menu-items/${item.id}/restore/`);
      showToast('Dish restored');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  if (!restaurant) return <p className='empty'>{error || 'Loading...'}</p>;

  // menu card sections that already exist (offered as suggestions when typing a category)
  const categories = [...new Set(restaurant.items.map((i) => i.category))];
  const sections = {};
  restaurant.items.forEach((i) => { (sections[i.category] = sections[i.category] || []).push(i); });

  return (
    <div className='container'>
      <Link to='/manage' className='back-link'>← Back to restaurants</Link>
      <div className='manage-head'>
        <h2 className='page-title'>{restaurant.name} - Menu</h2>
        <button className='btn' onClick={() => openForm({ ...EMPTY })}>+ Add dish</button>
      </div>

      {error && <p className='error' style={{ marginBottom: 16 }}>{error}</p>}

      {form && (
        <form onSubmit={save} className='crud-form'>
          <h3>{form.id ? 'Edit dish' : 'New dish'}</h3>
          <input name='category' list='category-list' placeholder='Menu card section (e.g. Starters, Biryani, Desserts)'
                 value={form.category} onChange={change} required />
          <datalist id='category-list'>
            {categories.map((c) => <option key={c} value={c} />)}
          </datalist>
          <input name='name' placeholder='Dish name' value={form.name} onChange={change} required />
          <textarea name='description' placeholder='Description (optional)' rows={2}
                    value={form.description} onChange={change} />
          <input name='price' type='number' step='0.01' min='0' placeholder='Price (Rs.)'
                 value={form.price} onChange={change} required />
          <label className='field-label'>Served at (meal timing - set in Restaurants → Edit)</label>
          <select className='co-input' name='meal' value={form.meal} onChange={change}>
            {MEAL_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <ImagePicker label='Dish image' current={form.image} onChange={setImageFile} />
          <div className='check-row'>
            <label className='check'>
              <input type='radio' name='food_type' checked={form.is_veg} onChange={() => setForm({ ...form, is_veg: true })} /> 🟢 Veg
            </label>
            <label className='check'>
              <input type='radio' name='food_type' checked={!form.is_veg} onChange={() => setForm({ ...form, is_veg: false })} /> 🔴 Non-veg
            </label>
            <label className='check'>
              <input type='checkbox' name='is_available' checked={form.is_available} onChange={change} /> Available
            </label>
          </div>
          <div className='form-actions'>
            <button type='submit' className='btn'>{form.id ? 'Update' : 'Save'}</button>
            <button type='button' className='btn btn-outline' onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}

      {restaurant.items.length === 0 && <p className='empty'>No dishes yet. Click "Add dish".</p>}

      {Object.entries(sections).map(([category, list]) => (
        <section key={category}>
          <h3 className='category-title'>{category}</h3>
          <div className='menu-grid'>
            {list.map((item) => (
              <div key={item.id} className={item.is_available ? 'dish-card' : 'dish-card unavailable'}>
                {item.image
                  ? <img className='dish-img' src={item.image} alt={item.name} />
                  : <div className='dish-img dish-img-empty'>🍛</div>}
                <div className='dish-body'>
                  <div className='dish-name'>
                    <span className={item.is_veg ? 'veg-dot' : 'veg-dot nonveg'}></span>{item.name}
                  </div>
                  <p className='dish-desc'>{item.description}</p>
                  <div className='dish-foot'>
                    <span className='price-tag'>Rs. {item.price}</span>
                    {item.meal !== 'ALL' && <span className='pill open'>{item.meal_label} {item.meal_time}</span>}
                    {!item.is_available && <span className='pill closed'>Unavailable</span>}
                  </div>
                  <div className='row-actions'>
                    <button className='btn btn-outline' onClick={() => openForm({ ...item })}>Edit</button>
                    <button className='btn btn-danger' onClick={() => remove(item)}>Delete</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      {hidden.length > 0 && (
        <section className='hidden-dishes'>
          <h3 className='category-title'>Deleted dishes ({hidden.length})</h3>
          <p className='muted'>These are hidden from customers. Restore a dish to put it back on the menu.</p>
          {hidden.map((item) => (
            <div key={item.id} className='manage-row'>
              <div className='manage-info'>
                <span className={item.is_veg ? 'veg-dot' : 'veg-dot nonveg'}></span><b>{item.name}</b>
                <p className='muted'>{item.category} | Rs. {item.price}</p>
              </div>
              <button className='btn btn-outline' onClick={() => restore(item)}>↩ Restore</button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
