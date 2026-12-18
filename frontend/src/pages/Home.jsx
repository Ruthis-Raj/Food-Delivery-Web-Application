import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { clearLocation, errorText, formatTime, getSavedLocation, rows, saveLocation } from '../api';
import Pagination from '../components/Pagination';

const PAGE_SIZE = 9;
const MEAL_CHIPS = [
  ['', '🍽️ All Meals'],
  ['BREAKFAST', '🌅 Breakfast'],
  ['LUNCH', '🍛 Lunch'],
  ['DINNER', '🌙 Dinner'],
];

export default function Home() {
  const [restaurants, setRestaurants] = useState([]);
  const [count, setCount] = useState(0);
  const [cuisines, setCuisines] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [meal, setMeal] = useState('');
  const [ordering, setOrdering] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [vegOnly, setVegOnly] = useState(false);
  const [loc, setLoc] = useState(() => getSavedLocation());
  const [locStatus, setLocStatus] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [search]);

  const load = () => {
    const params = { page };
    if (debounced) params.search = debounced;
    if (cuisine) params.cuisine = cuisine;
    if (meal) params.meal = meal;
    if (ordering) params.ordering = ordering;
    if (openOnly) params.open = 1;
    if (vegOnly) params.veg = 1;
    if (loc?.lat != null && loc?.lng != null) {
      params.lat = loc.lat;
      params.lng = loc.lng;
    }
    return api.get('restaurants/', { params })
      .then((res) => { setRestaurants(rows(res.data)); setCount(res.data.count ?? rows(res.data).length); setError(''); })
      .catch((err) => setError(errorText(err)))
      .finally(() => setLoading(false));
  };

  useEffect(() => { api.get('restaurants/cuisines/').then((res) => setCuisines(res.data)).catch(() => {}); }, []);

  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [debounced, cuisine, meal, ordering, openOnly, vegOnly, loc?.lat, loc?.lng, page]);

  const detectLocation = () => {
    if (!navigator.geolocation) { setLocStatus('Geolocation is not supported by your browser.'); return; }
    setLocStatus('Detecting your location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) };
        saveLocation(next);
        setLoc(next);
        setPage(1);
        setLocStatus('');
      },
      () => setLocStatus('Location permission denied. You can pick your location at checkout.')
    );
  };

  const resetLocation = () => { clearLocation(); setLoc(null); setPage(1); setLocStatus(''); };

  const reset = (setter) => (value) => { setter(value); setPage(1); };
  const noEmail = sessionStorage.getItem('has_email') === '0';
  const filtered = debounced || cuisine || meal || openOnly || vegOnly;

  return (
    <div className='container'>
      <div className='hero swiggy-hero'>
        <div className='hero-text'>
          <span className='hero-kicker'>FAST DELIVERY · LIVE KITCHEN MENUS</span>
          <h1>Craving something delicious?</h1>
          <p>Explore top local kitchens for Breakfast, Lunch &amp; Dinner — fresh from the restaurant to your door.</p>
        </div>
        <div className='hero-badges'>
          <div className='hero-stat'><b>🌅 Breakfast</b><span>Morning specials</span></div>
          <div className='hero-stat'><b>🍛 Lunch</b><span>Combos &amp; thalis</span></div>
          <div className='hero-stat'><b>🌙 Dinner</b><span>Late-night bites</span></div>
        </div>
      </div>

      {noEmail && (
        <p className='warn-box'>⚠ Your account has no email. <Link to='/profile'>Add it in your profile</Link> to use Forgot password and get your bill by email.</p>
      )}

      <div className='search-bar'>
        <input className='co-input search-input' placeholder='🔍 Search for restaurants, cuisines or dishes (e.g. Biryani, Dosa)'
               value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className='co-input' value={cuisine} onChange={(e) => reset(setCuisine)(e.target.value)}>
          <option value=''>All cuisines</option>
          {cuisines.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className='co-input' value={ordering} onChange={(e) => reset(setOrdering)(e.target.value)}>
          <option value=''>Sort: Relevance</option>
          <option value='rating'>Rating: High to Low</option>
          <option value='delivery_fee'>Delivery Fee: Low to High</option>
          <option value='name'>Name: A to Z</option>
        </select>
      </div>

      <div className='filter-row'>
        {MEAL_CHIPS.map(([key, label]) => (
          <button key={key || 'all'} className={meal === key ? 'chip active' : 'chip'} onClick={() => reset(setMeal)(key)}>
            {label}
          </button>
        ))}
        <button className={openOnly ? 'chip active' : 'chip'} onClick={() => reset(setOpenOnly)(!openOnly)}>🟢 Open Now</button>
        <button className={vegOnly ? 'chip active' : 'chip'} onClick={() => reset(setVegOnly)(!vegOnly)}>🥦 Pure Veg</button>
        {loc ? (
          <button className='chip active' onClick={resetLocation}>📍 Within 20 km ✖</button>
        ) : (
          <button className='chip' onClick={detectLocation}>📍 Near Me (20 km)</button>
        )}
        {filtered && (
          <button className='chip' onClick={() => { setSearch(''); setCuisine(''); setMeal(''); setOpenOnly(false); setVegOnly(false); setOrdering(''); setPage(1); }}>
            ✖ Clear all
          </button>
        )}
      </div>
      {locStatus && <p className='muted' style={{ marginBottom: 10 }}>{locStatus}</p>}

      <h2 className='page-title'>{filtered ? `${count} restaurant${count === 1 ? '' : 's'} found` : 'Top restaurants near you'}</h2>
      {error && <p className='error' style={{ marginBottom: 16 }}>{error}</p>}
      {!error && !loading && restaurants.length === 0 && (
        <p className='empty'>{filtered ? 'No restaurant or dish matches your filters.' : 'No restaurants registered yet. Please check back soon.'}</p>
      )}

      <div className='grid'>
        {restaurants.map((r) => (
          <Link key={r.id} to={`/restaurant/${r.id}`} className={r.is_open_now ? 'card restaurant-card' : 'card restaurant-card is-closed'}>
            <div className='card-media'>
              {r.image ? (
                <img className='card-img' src={r.image} alt={r.name} />
              ) : (
                <div className='card-img-placeholder'>🍽️</div>
              )}
              <span className='media-offer'>
                {r.distance_km != null
                  ? `📍 ${r.distance_km} km · ₹${Number(r.estimated_delivery_fee)} DELIVERY`
                  : 'DELIVERY FROM ₹20 · UP TO 20 KM'}
              </span>
              <span className={r.is_open_now ? 'media-status open' : 'media-status closed'}>
                {r.is_open_now ? 'OPEN' : 'CLOSED'}
              </span>
            </div>
            <div className='card-body'>
              <div className='card-title-row'>
                <h3>{r.name}</h3>
                <span className='rating-badge'>{r.avg_rating ? `★ ${r.avg_rating}` : '★ NEW'}</span>
              </div>
              <p className='muted'>{r.cuisine} · {r.address}</p>
              {r.matched_dishes.length > 0 && <p className='match-line'>🍴 {r.matched_dishes.join(', ')}</p>}
              <p className='hours'>
                🕒 {formatTime(r.opening_time)} - {formatTime(r.closing_time)}
              </p>
              <p className='fee-line'>
                Min order Rs. {Number(r.min_order)}
                {r.review_count > 0 && <> · {r.review_count} review{r.review_count > 1 ? 's' : ''}</>}
              </p>
              <span className='btn btn-block card-cta'>View Menu &amp; Order →</span>
            </div>
          </Link>
        ))}
      </div>

      <Pagination page={page} count={count} pageSize={PAGE_SIZE} onChange={(p) => { setPage(p); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
    </div>
  );
}
