import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { dateTime, formatTime, getSavedLocation } from '../api';
import { useCart } from '../context/CartContext';

const MEAL_ICON = { BREAKFAST: '🌅', LUNCH: '🍛', DINNER: '🌙' };

const Stars = ({ n }) => <span className='stars'>{'★'.repeat(n)}{'☆'.repeat(5 - n)}</span>;

function isTimeInSlot(start, end) {
  if (!start || !end) return false;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const s = sh * 60 + sm;
  const e = eh * 60 + em;
  return s <= e ? cur >= s && cur <= e : cur >= s || cur <= e;
}

export default function RestaurantPage() {
  const { id } = useParams();
  const { cart, addToCart, changeQty, total } = useCart();
  const [restaurant, setRestaurant] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [filter, setFilter] = useState('all'); // all | veg | nonveg
  const [meal, setMeal] = useState('ALL');     // ALL | BREAKFAST | LUNCH | DINNER
  const [text, setText] = useState('');

  useEffect(() => {
    const loc = getSavedLocation();
    const params = loc?.lat != null && loc?.lng != null ? { lat: loc.lat, lng: loc.lng } : {};
    api.get(`restaurants/${id}/`, { params }).then((res) => setRestaurant(res.data));
    api.get(`restaurants/${id}/reviews/`).then((res) => setReviews(res.data));
  }, [id]);

  if (!restaurant) return <p className='empty'>Loading menu...</p>;

  const dishes = restaurant.items.filter((i) => {
    if (!i.is_available) return false;
    if (filter === 'veg' && !i.is_veg) return false;
    if (filter === 'nonveg' && i.is_veg) return false;
    if (meal !== 'ALL' && i.meal !== meal && i.meal !== 'ALL') return false;
    if (text && !i.name.toLowerCase().includes(text.toLowerCase())) return false;
    return true;
  });

  const sections = {};
  dishes.forEach((d) => {
    const name = d.category || 'Menu';
    (sections[name] = sections[name] || []).push(d);
  });

  const slots = [
    ['BREAKFAST', 'Breakfast', restaurant.breakfast_start, restaurant.breakfast_end],
    ['LUNCH', 'Lunch', restaurant.lunch_start, restaurant.lunch_end],
    ['DINNER', 'Dinner', restaurant.dinner_start, restaurant.dinner_end],
  ];

  const cartQtyFor = (itemId) => cart.find((c) => c.id === itemId)?.qty || 0;
  const cartCount = cart.reduce((s, c) => s + c.qty, 0);
  const outOfRange = restaurant.distance_km != null && Number(restaurant.distance_km) > 20;

  return (
    <div className='container' style={{ paddingBottom: cartCount > 0 ? 96 : 48 }}>
      <div className='restaurant-header'>
        {restaurant.image
          ? <img className='header-img' src={restaurant.image} alt={restaurant.name} />
          : <div className='header-img thumb-empty'>🍽️</div>}
        <div style={{ flex: 1 }}>
          <h2>{restaurant.name}
            {restaurant.avg_rating && <span className='rating-badge'>★ {restaurant.avg_rating} <small>({restaurant.review_count})</small></span>}
          </h2>
          <p className='muted'>{restaurant.cuisine} · {restaurant.address}</p>
          <p className='hours'>
            🕒 Open {formatTime(restaurant.opening_time)} - {formatTime(restaurant.closing_time)}
            <span className={restaurant.is_open_now ? 'pill open' : 'pill closed'}>
              {restaurant.is_open_now ? 'Open now' : 'Closed now'}
            </span>
          </p>
          <p className='fee-line'>
            🛵 {restaurant.distance_km != null
              ? `${restaurant.distance_km} km away · Delivery ₹${Number(restaurant.estimated_delivery_fee)}`
              : 'Delivery from ₹20 (by distance, max 20 km)'} · Minimum order Rs. {Number(restaurant.min_order)} · GST 18% extra
            {restaurant.fssai_license && <> · FSSAI {restaurant.fssai_license}</>}
          </p>
        </div>
      </div>

      {outOfRange && (
        <p className='error' style={{ marginBottom: 16 }}>
          Outside delivery area: {restaurant.name} delivers only up to 20 km from the kitchen (your saved location is {restaurant.distance_km} km away).
        </p>
      )}
      {!restaurant.is_open_now && (
        <p className='error' style={{ marginBottom: 16 }}>
          This restaurant is closed right now. You can browse the menu, and ordering opens at {formatTime(restaurant.opening_time)}.
        </p>
      )}

      <div className='meal-slots'>
        {slots.map(([key, label, start, end]) => {
          const live = isTimeInSlot(start, end);
          return (
            <button key={key} className={meal === key ? 'slot active' : 'slot'} onClick={() => setMeal(meal === key ? 'ALL' : key)}>
              <span>{MEAL_ICON[key]} <b>{label}</b></span>
              <small>{formatTime(start)} - {formatTime(end)}</small>
              {live && <span className='slot-live'>Serving Now</span>}
            </button>
          );
        })}
      </div>

      <div className='filter-row'>
        <button className={filter === 'all' ? 'chip active' : 'chip'} onClick={() => setFilter('all')}>All</button>
        <button className={filter === 'veg' ? 'chip active' : 'chip'} onClick={() => setFilter('veg')}>
          <span className='veg-dot'></span>Veg
        </button>
        <button className={filter === 'nonveg' ? 'chip active' : 'chip'} onClick={() => setFilter('nonveg')}>
          <span className='veg-dot nonveg'></span>Non-veg
        </button>
        <input className='co-input dish-search' placeholder='Search dishes in this menu' value={text} onChange={(e) => setText(e.target.value)} />
      </div>

      {dishes.length === 0 && <p className='empty'>No dishes to show for this selection.</p>}

      {Object.entries(sections).map(([category, list]) => (
        <section key={category}>
          <h3 className='category-title'>{category} ({list.length})</h3>
          {list.map((item) => {
            const canOrder = restaurant.is_open_now && item.available_now && !outOfRange;
            const qty = cartQtyFor(item.id);
            return (
              <div key={item.id} className={item.available_now ? 'menu-item' : 'menu-item off-hours'}>
                <div className='menu-info'>
                  <div className='menu-name'>
                    <span className={item.is_veg ? 'veg-dot' : 'veg-dot nonveg'}
                          title={item.is_veg ? 'Veg' : 'Non-veg'}></span>
                    {item.name}
                    {item.meal !== 'ALL' && <span className='meal-tag'>{MEAL_ICON[item.meal]} {item.meal_label}</span>}
                  </div>
                  <p className='menu-price'>Rs. {item.price}</p>
                  {item.description && <p className='menu-desc'>{item.description}</p>}
                  {!item.available_now && <p className='meal-note'>Served only for {item.meal_label}: {item.meal_time}</p>}
                </div>
                <div className='menu-side'>
                  {item.image && <img className='menu-img' src={item.image} alt={item.name} />}
                  {qty > 0 && canOrder ? (
                    <div className='stepper-btn'>
                      <button type='button' onClick={() => changeQty(item.id, -1)}>−</button>
                      <span>{qty}</span>
                      <button type='button' onClick={() => changeQty(item.id, 1)}>+</button>
                    </div>
                  ) : (
                    <button className='btn add-btn' disabled={!canOrder} onClick={() => addToCart(item, restaurant.id)}>
                      {outOfRange ? 'Too far' : !restaurant.is_open_now ? 'Closed' : item.available_now ? 'ADD +' : 'Not now'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ))}

      <section className='reviews'>
        <h3 className='category-title'>Ratings &amp; reviews</h3>
        {reviews.length === 0 && <p className='muted'>No reviews yet. Order and be the first to rate!</p>}
        {reviews.map((r) => (
          <div key={r.id} className='review-card'>
            <div><b>{r.customer}</b> <Stars n={r.rating} /> <small className='muted'>{dateTime(r.created_at)}</small></div>
            {r.comment && <p>{r.comment}</p>}
          </div>
        ))}
      </section>

      {cartCount > 0 && (
        <div className='floating-cart'>
          <div>
            <b>{cartCount} item{cartCount > 1 ? 's' : ''}</b> · Rs. {total} <small>(plus GST &amp; delivery)</small>
          </div>
          <Link to='/cart' className='floating-cart-btn'>View Cart →</Link>
        </div>
      )}
    </div>
  );
}
