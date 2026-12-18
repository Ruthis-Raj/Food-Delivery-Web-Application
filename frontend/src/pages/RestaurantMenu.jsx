import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText, formatTime, toFormData } from '../api';
import { useToast } from '../context/ToastContext';
import ImagePicker from '../components/ImagePicker';

const EMPTY = { category: '', name: '', description: '', price: '', is_veg: true, is_available: true, meal: 'ALL' };
const MEAL_OPTIONS = [
  ['ALL', 'All day'],
  ['BREAKFAST', 'Breakfast'],
  ['LUNCH', 'Lunch'],
  ['DINNER', 'Dinner'],
];

export default function RestaurantMenu() {
  const [restaurant, setRestaurant] = useState(null);
  const [hidden, setHidden] = useState([]);
  const [form, setForm] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [mealFilter, setMealFilter] = useState('FILTER_ALL');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const { showToast } = useToast();

  const load = async () => {
    try {
      const res = await api.get('restaurant/my/');
      setRestaurant(res.data);
      const del = await api.get(`menu-items/?deleted=1&restaurant=${res.data.id}`);
      setHidden(del.data);
    } catch (err) {
      setError(errorText(err));
    }
  };

  useEffect(() => { load(); }, []);

  const openForm = (values) => { setForm(values); setImageFile(null); setError(''); };

  const change = (e) => {
    const { name, value, type, checked } = e.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  const save = async (e) => {
    e.preventDefault();
    setError('');
    const body = toFormData({
      restaurant: restaurant.id,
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
      showToast(form.id ? 'Dish updated' : 'Dish posted to menu');
      setForm(null);
      load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const toggleAvailable = async (item) => {
    try {
      await api.patch(`menu-items/${item.id}/`, { is_available: !item.is_available });
      showToast(item.is_available ? `${item.name} marked Out of Stock` : `${item.name} is now Available`);
      load();
    } catch (err) {
      showToast(errorText(err), 'error');
    }
  };

  const remove = async (item) => {
    if (!window.confirm(`Delete "${item.name}" from your menu? (You can restore it later.)`)) return;
    setError('');
    try {
      await api.delete(`menu-items/${item.id}/`);
      showToast('Dish deleted (restorable below)');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const restore = async (item) => {
    try {
      await api.post(`menu-items/${item.id}/restore/`);
      showToast('Dish restored to menu');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  if (!restaurant) return <p className='empty'>{error || 'Loading menu...'}</p>;

  const categories = [...new Set(restaurant.items.map((i) => i.category))];
  const visibleItems = restaurant.items.filter((i) => {
    if (mealFilter !== 'FILTER_ALL' && i.meal !== mealFilter) return false;
    if (search && !i.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const sections = {};
  visibleItems.forEach((i) => { (sections[i.category] = sections[i.category] || []).push(i); });

  return (
    <div className='container'>
      <div className='manage-head'>
        <div>
          <h2 className='page-title'>{restaurant.name} — Menu Management</h2>
          <p className='muted'>
            🌅 Breakfast: {formatTime(restaurant.breakfast_start)}–{formatTime(restaurant.breakfast_end)} ·
            🍛 Lunch: {formatTime(restaurant.lunch_start)}–{formatTime(restaurant.lunch_end)} ·
            🌙 Dinner: {formatTime(restaurant.dinner_start)}–{formatTime(restaurant.dinner_end)}{' '}
            <Link to='/restaurant/settings' style={{ color: 'var(--orange)', fontWeight: 600 }}>Edit timings</Link>
          </p>
        </div>
        <button className='btn' onClick={() => openForm({ ...EMPTY })}>+ Post New Food Item</button>
      </div>

      {error && <p className='error' style={{ marginBottom: 16 }}>{error}</p>}

      {form && (
        <form onSubmit={save} className='crud-form'>
          <h3>{form.id ? 'Update food item' : 'Post new food item'}</h3>
          <input name='category' list='category-list' placeholder='Category (e.g. Breakfast Specials, Biryani, Starters, Desserts)'
                 value={form.category} onChange={change} required />
          <datalist id='category-list'>
            {categories.map((c) => <option key={c} value={c} />)}
          </datalist>
          <input name='name' placeholder='Dish name' value={form.name} onChange={change} required />
          <textarea name='description' placeholder='Description (ingredients, portion size, spice level)' rows={2}
                    value={form.description} onChange={change} />
          <div className='time-row'>
            <div>
              <label className='field-label'>Price (Rs.)</label>
              <input name='price' type='number' step='0.01' min='0' placeholder='Price (Rs.)'
                     value={form.price} onChange={change} required />
            </div>
            <div>
              <label className='field-label'>Served Time Slot</label>
              <select className='co-input' name='meal' value={form.meal} onChange={change} style={{ marginTop: 0 }}>
                {MEAL_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
          <ImagePicker label='Dish photo' current={form.image} onChange={setImageFile} />
          <div className='check-row'>
            <label className='check'>
              <input type='radio' name='food_type' checked={form.is_veg} onChange={() => setForm({ ...form, is_veg: true })} /> 🟢 Veg
            </label>
            <label className='check'>
              <input type='radio' name='food_type' checked={!form.is_veg} onChange={() => setForm({ ...form, is_veg: false })} /> 🔴 Non-veg
            </label>
            <label className='check'>
              <input type='checkbox' name='is_available' checked={form.is_available} onChange={change} /> Available for ordering
            </label>
          </div>
          <div className='form-actions'>
            <button type='submit' className='btn'>{form.id ? 'Update Dish' : 'Post Dish'}</button>
            <button type='button' className='btn btn-outline' onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}

      <div className='filter-row' style={{ marginTop: 14, marginBottom: 14 }}>
        <button className={mealFilter === 'FILTER_ALL' ? 'chip active' : 'chip'} onClick={() => setMealFilter('FILTER_ALL')}>All ({restaurant.items.length})</button>
        {MEAL_OPTIONS.map(([key, label]) => (
          <button key={key} className={mealFilter === key ? 'chip active' : 'chip'} onClick={() => setMealFilter(key)}>
            {key === 'BREAKFAST' ? '🌅 ' : key === 'LUNCH' ? '🍛 ' : key === 'DINNER' ? '🌙 ' : ''}{label}
          </button>
        ))}
        <input className='co-input dish-search' placeholder='Search your dishes...' value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {visibleItems.length === 0 && <p className='empty'>No dishes match this filter. Click "+ Post New Food Item".</p>}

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
                  <p className='dish-desc'>{item.description || 'No description added'}</p>
                  <div className='dish-foot'>
                    <span className='price-tag'>Rs. {item.price}</span>
                    <span className={item.meal === 'ALL' ? 'pill open' : 'meal-tag'}>
                      {item.meal === 'ALL' ? 'All Day' : `${item.meal_label} ${item.meal_time}`}
                    </span>
                  </div>
                  <div className='row-actions' style={{ marginTop: 6 }}>
                    <button className='btn btn-outline' onClick={() => toggleAvailable(item)}>
                      {item.is_available ? 'In Stock' : 'Out of Stock'}
                    </button>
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
          <p className='muted'>Hidden from customers. Restore a dish to put it back on your menu.</p>
          {hidden.map((item) => (
            <div key={item.id} className='manage-row'>
              <div className='manage-info'>
                <span className={item.is_veg ? 'veg-dot' : 'veg-dot nonveg'}></span><b>{item.name}</b>
                <p className='muted'>{item.category} | Rs. {item.price} | {item.meal_label}</p>
              </div>
              <button className='btn btn-outline' onClick={() => restore(item)}>↩ Restore</button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
