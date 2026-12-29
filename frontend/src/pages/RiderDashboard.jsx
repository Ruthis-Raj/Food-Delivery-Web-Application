import { useEffect, useRef, useState } from 'react';
import api, { dateTime, errorText, rows } from '../api';
import { useToast } from '../context/ToastContext';
import usePolling from '../hooks/usePolling';
import Pagination from '../components/Pagination';
import StatusTimeline from '../components/StatusTimeline';

const PAGE_SIZE = 8;

export default function RiderDashboard() {
  const [stats, setStats] = useState(null);
  const [tab, setTab] = useState('available'); // available | active | completed
  const [orders, setOrders] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  const loadStats = () =>
    api.get('rider/dashboard/').then((res) => setStats(res.data)).catch((err) => setError(errorText(err)));

  const loadOrders = () => {
    const url = tab === 'available' ? 'rider/available-orders/' : 'rider/my-orders/';
    const params = tab === 'available' ? { page } : { page, state: tab };
    return api.get(url, { params })
      .then((res) => { setOrders(rows(res.data)); setCount(res.data.count ?? 0); setError(''); })
      .catch((err) => setError(errorText(err)));
  };

  const refresh = () => { loadStats(); loadOrders(); };

  useEffect(() => { loadStats(); }, []);
  useEffect(() => { loadOrders(); }, [tab, page]);
  usePolling(refresh);

  // notification: tell the online rider when a new order arrives
  const lastCount = useRef(null);
  useEffect(() => {
    if (!stats) return;
    if (stats.is_rider_online && lastCount.current !== null && stats.available_count > lastCount.current) {
      showToast('New order waiting. Open Available Pickups to accept it.');
    }
    lastCount.current = stats.available_count;
  }, [stats]);

  const toggleOnline = async () => {
    try {
      const res = await api.patch('rider/availability/', { is_rider_online: !stats.is_rider_online });
      setStats((s) => ({ ...s, is_rider_online: res.data.is_rider_online }));
      showToast(res.data.is_rider_online ? 'You are now Online for deliveries' : 'You are now Offline');
    } catch (err) {
      showToast(errorText(err), 'error');
    }
  };

  const acceptOrder = async (id) => {
    try {
      await api.post(`rider/orders/${id}/accept/`);
      showToast(`Accepted Order #${id}!`);
      setTab('active');
      setPage(1);
      refresh();
    } catch (err) {
      showToast(errorText(err), 'error');
      refresh();
    }
  };

  const updateStatus = async (id, status) => {
    try {
      await api.patch(`rider/orders/${id}/status/`, { status });
      showToast('Order delivered!');
      refresh();
    } catch (err) {
      showToast(errorText(err), 'error');
    }
  };

  if (!stats) return <p className='empty'>{error || 'Loading rider dashboard...'}</p>;

  return (
    <div className='container'>
      <div className='partner-banner rider-banner'>
        <div>
          <h2>Rider Delivery Hub
            <span className={stats.is_rider_online ? 'pill open' : 'pill closed'}>
              {stats.is_rider_online ? 'Online' : 'Offline'}
            </span>
          </h2>
          <p className='muted'>
            🛵 {stats.vehicle_type || 'Vehicle'} {stats.vehicle_number ? `· ${stats.vehicle_number}` : ''}
          </p>
        </div>
        <div className='row-actions'>
          <button className={stats.is_rider_online ? 'btn btn-outline' : 'btn'} onClick={toggleOnline}>
            {stats.is_rider_online ? 'Go Offline' : 'Go Online'}
          </button>
          <button className='btn btn-outline' onClick={refresh}>↻ Refresh</button>
        </div>
      </div>

      <div className='stat-grid'>
        <div className='stat-card'>
          <span className='stat-icon'>📦</span>
          <small>Available Pickups</small>
          <b>{stats.available_count}</b>
        </div>
        <div className='stat-card'>
          <span className='stat-icon'>🛵</span>
          <small>Active Deliveries</small>
          <b>{stats.active_count}</b>
        </div>
        <div className='stat-card'>
          <span className='stat-icon'>✅</span>
          <small>Delivered Today</small>
          <b>{stats.delivered_today}</b>
          <em>{stats.total_delivered} all-time</em>
        </div>
        <div className='stat-card'>
          <span className='stat-icon'>💰</span>
          <small>Today&apos;s Delivery Earnings</small>
          <b>Rs. {Number(stats.earnings_today).toFixed(2)}</b>
          <em>Rs. {Number(stats.total_earnings).toFixed(2)} total</em>
        </div>
      </div>

      <div className='filter-row' style={{ marginBottom: 16 }}>
        <button className={tab === 'available' ? 'chip active' : 'chip'} onClick={() => { setTab('available'); setPage(1); }}>
          Available Pickups ({stats.available_count})
        </button>
        <button className={tab === 'active' ? 'chip active' : 'chip'} onClick={() => { setTab('active'); setPage(1); }}>
          Active Deliveries ({stats.active_count})
        </button>
        <button className={tab === 'completed' ? 'chip active' : 'chip'} onClick={() => { setTab('completed'); setPage(1); }}>
          Completed ({stats.total_delivered})
        </button>
      </div>

      {error && <p className='error' style={{ marginBottom: 16 }}>{error}</p>}
      {orders.length === 0 && (
        <p className='empty'>
          {tab === 'available' ? 'No orders waiting for pickup right now.' : tab === 'active' ? 'No active deliveries.' : 'No completed deliveries yet.'}
        </p>
      )}

      {orders.map((o) => (
        <div key={o.id} className='order-card'>
          <div className='order-head'>
            <b>#{o.id} — {o.restaurant_name}</b>
            <span className={`status ${o.status}`}>{o.status.replace(/_/g, ' ')}</span>
          </div>
          <p className='muted'>{dateTime(o.created_at)} · Delivery Earning: <b>Rs. {o.delivery_fee}</b></p>

          {tab !== 'available' && <StatusTimeline order={o} />}

          <div className='rider-route'>
            <div><b>🏪 Pickup:</b> {o.restaurant_name} — {o.restaurant_address}</div>
            <div><b>📍 Drop-off:</b> {o.customer_name || o.customer} ({o.phone}) — {o.address}</div>
          </div>

          {o.latitude != null && (
            <p className='muted' style={{ marginBottom: 6 }}>
              <a className='map-link' target='_blank' rel='noreferrer'
                 href={`https://www.openstreetmap.org/?mlat=${o.latitude}&mlon=${o.longitude}#map=17/${o.latitude}/${o.longitude}`}>
                🗺️ Open Customer Pin on Map
              </a>
            </p>
          )}

          <ul className='order-items'>
            {o.items.map((i, idx) => <li key={idx}>{i.item_name} × {i.quantity}</li>)}
          </ul>

          <p className='order-total'>
            Order Total: Rs. {o.total} ·{' '}
            <span style={{ color: o.payment_status === 'PENDING' ? 'var(--red)' : 'var(--green)' }}>
              {o.payment_status === 'PENDING' ? `Collect Cash Rs. ${o.total} (COD)` : `${o.payment_method_label} (Paid)`}
            </span>
          </p>

          <div className='row-actions' style={{ marginTop: 12 }}>
            {tab === 'available' && (
              <button className='btn' disabled={!stats.is_rider_online} onClick={() => acceptOrder(o.id)}>
                {stats.is_rider_online ? 'Accept Delivery' : 'Go Online to Accept'}
              </button>
            )}
            {tab === 'active' && o.status !== 'OUT_FOR_DELIVERY' && (
              <p className='muted'>Waiting for the hotel to send this order out</p>
            )}
            {tab === 'active' && o.status === 'OUT_FOR_DELIVERY' && (
              <button className='btn' onClick={() => updateStatus(o.id, 'DELIVERED')}>
                Mark Delivered {o.payment_status === 'PENDING' ? '(Cash Collected)' : ''}
              </button>
            )}
          </div>
        </div>
      ))}

      <Pagination page={page} count={count} pageSize={PAGE_SIZE} onChange={setPage} />
    </div>
  );
}
