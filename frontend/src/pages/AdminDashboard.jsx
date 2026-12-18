import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText } from '../api';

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

export default function AdminDashboard() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  const load = () => api.get('admin/dashboard/').then((res) => setD(res.data)).catch((err) => setError(errorText(err)));
  useEffect(() => { load(); }, []);

  if (!d) return <p className='empty'>{error || 'Loading...'}</p>;

  const max = Math.max(1, ...d.last7.map((x) => Number(x.sales)));
  const dish = (t) => (t ? `${t.name} (${t.quantity})` : '—');

  return (
    <div className='container'>
      <div className='manage-head'>
        <h2 className='page-title'>Dashboard <small className='muted'>— {new Date(d.date).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</small></h2>
        <button className='btn btn-outline' onClick={load}>↻ Refresh</button>
      </div>

      <div className='stat-grid'>
        <Stat icon='🧾' label="Today's orders" value={d.orders_today} note={d.cancelled_today ? `${d.cancelled_today} cancelled` : 'excluding cancelled'} />
        <Stat icon='💰' label='Total sales today' value={rs(d.sales_today)} note='including GST' />
        <Stat icon='🏛️' label='GST collected today' value={rs(d.gst_today)} note='CGST 9% + SGST 9%' />
        <Stat icon='🔥' label='Most-ordered dish today' value={dish(d.top_dish_today)} note={d.top_dish_today?.restaurant} />
      </div>

      <div className='stat-grid small'>
        <Stat icon='🆕' label='New orders waiting' value={d.new_orders} />
        <Stat icon='👨‍🍳' label='In progress' value={d.in_progress} />
        <Stat icon='📦' label='All-time orders' value={d.total_orders} />
        <Stat icon='🏆' label='All-time top dish' value={dish(d.top_dish_overall)} note={d.top_dish_overall?.restaurant} />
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
        <Link to='/manage-orders' className='btn'>View orders</Link>
        <Link to='/coupons' className='btn btn-outline'>Coupons</Link>
      </div>
    </div>
  );
}
