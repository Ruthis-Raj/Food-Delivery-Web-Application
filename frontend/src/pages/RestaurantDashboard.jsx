import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText, formatTime } from '../api';
import { useToast } from '../context/ToastContext';

const rs = (n) => `Rs. ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Stat({ icon, label, value, note }) {
  return (
    <div className='stat-card'>
      <span className='stat-icon'>{icon}</span>
      <small>{label}</small>
      <b>{value}</b>
      {note && <em>{note}</em>}
    </div>
  );
}

export default function RestaurantDashboard() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  const load = () =>
    api.get('restaurant/dashboard/')
      .then((res) => { setD(res.data); setError(''); })
      .catch((err) => setError(errorText(err)));

  useEffect(() => { load(); }, []);

  const toggleOpen = async () => {
    if (!d?.restaurant) return;
    try {
      await api.patch(`restaurants/${d.restaurant.id}/`, { is_open: !d.restaurant.is_open });
      showToast(d.restaurant.is_open ? 'Store paused (not accepting orders)' : 'Store is now accepting orders');
      load();
    } catch (err) {
      showToast(errorText(err), 'error');
    }
  };

  if (!d) return <p className='empty'>{error || 'Loading...'}</p>;

  const rest = d.restaurant;
  const max = Math.max(1, ...d.last7.map((x) => Number(x.sales)));
  const dish = (t) => (t ? `${t.name} (${t.quantity})` : '—');

  return (
    <div className='container'>
      {rest && (rest.latitude == null || rest.longitude == null) && (
        <p className='warn-box'>
          ⚠ Your kitchen location is not pinned on the map yet.{' '}
          <Link to='/restaurant/settings'>Pin your kitchen location</Link> so customers within 20 km get automatic km-based delivery fees.
        </p>
      )}
      {rest && (
        <div className='partner-banner'>
          <div className='partner-banner-left'>
            {rest.image ? <img className='manage-thumb' src={rest.image} alt={rest.name} /> : <div className='manage-thumb thumb-empty'>🏪</div>}
            <div>
              <h2>{rest.name}
                <span className={rest.is_open_now ? 'pill open' : 'pill closed'}>
                  {rest.is_open_now ? 'Open Now' : rest.is_open ? 'Outside Hours' : 'Orders Paused'}
                </span>
              </h2>
              <p className='muted'>{rest.cuisine} · {rest.address}{rest.fssai_license ? ` · FSSAI ${rest.fssai_license}` : ''}</p>
              <p className='muted'>
                🌅 Breakfast {formatTime(rest.breakfast_start)}-{formatTime(rest.breakfast_end)} ·
                🍛 Lunch {formatTime(rest.lunch_start)}-{formatTime(rest.lunch_end)} ·
                🌙 Dinner {formatTime(rest.dinner_start)}-{formatTime(rest.dinner_end)}
              </p>
            </div>
          </div>
          <div className='row-actions'>
            <button className={rest.is_open ? 'btn btn-outline' : 'btn'} onClick={toggleOpen}>
              {rest.is_open ? 'Pause Orders' : 'Go Online (Accept Orders)'}
            </button>
            <Link to='/restaurant/menu' className='btn'>Manage Menu ({rest.items.length})</Link>
          </div>
        </div>
      )}

      <div className='manage-head'>
        <h2 className='page-title'>Kitchen Dashboard <small className='muted'>— {new Date(d.date).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</small></h2>
        <button className='btn btn-outline' onClick={load}>↻ Refresh</button>
      </div>

      <div className='stat-grid'>
        <Stat icon='🧾' label="Today's orders" value={d.orders_today} note={d.cancelled_today ? `${d.cancelled_today} cancelled` : 'excluding cancelled'} />
        <Stat icon='💰' label='Sales today' value={rs(d.sales_today)} note='including GST' />
        <Stat icon='🏛️' label='GST collected today' value={rs(d.gst_today)} note='CGST 9% + SGST 9%' />
        <Stat icon='🔥' label='Top dish today' value={dish(d.top_dish_today)} />
      </div>

      <div className='stat-grid small'>
        <Stat icon='🆕' label='New orders waiting' value={d.new_orders} />
        <Stat icon='👨‍🍳' label='In progress' value={d.in_progress} />
        <Stat icon='📦' label='All-time orders' value={d.total_orders} />
        <Stat icon='🏆' label='All-time top dish' value={dish(d.top_dish_overall)} />
      </div>

      <section className='co-card'>
        <h3>Sales - last 7 days</h3>
        <div className='bars'>
          {d.last7.map((x) => (
            <div key={x.date} className='bar-col' title={rs(x.sales)}>
              <span className='bar-val'>{Number(x.sales) ? Math.round(x.sales) : ''}</span>
              <div className='bar' style={{ height: `${(Number(x.sales) / max) * 100}%` }} />
              <small>{new Date(x.date).toLocaleDateString('en-IN', { weekday: 'short' })}</small>
            </div>
          ))}
        </div>
        <p className='muted'>All-time sales {rs(d.total_sales)} · GST {rs(d.total_gst)} · cancelled orders are not counted.</p>
      </section>

      <div className='row-actions'>
        <Link to='/restaurant/orders' className='btn'>View Incoming Orders</Link>
        <Link to='/restaurant/menu' className='btn btn-outline'>Post / Edit Food Items</Link>
        <Link to='/restaurant/settings' className='btn btn-outline'>Edit Details &amp; Meal Timings</Link>
      </div>
    </div>
  );
}
