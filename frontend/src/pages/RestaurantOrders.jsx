import { useEffect, useState } from 'react';
import api, { dateTime, errorText, rows } from '../api';
import usePolling from '../hooks/usePolling';
import Pagination from '../components/Pagination';
import StatusTimeline from '../components/StatusTimeline';
import BillModal from '../components/Bill';

const STATUSES = ['PLACED', 'RIDER_ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'];
const PAGE_SIZE = 8;

export default function RestaurantOrders() {
  const [orders, setOrders] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const [billOf, setBillOf] = useState(null);
  const [error, setError] = useState('');

  const load = () =>
    api.get('restaurant/orders/', { params: { page, ...(filter ? { status: filter } : {}) } })
      .then((res) => { setOrders(rows(res.data)); setCount(res.data.count ?? 0); setError(''); })
      .catch((err) => setError(errorText(err)));

  useEffect(() => { load(); }, [page, filter]);
  usePolling(load);

  const setStatus = async (id, status) => {
    setError('');
    try {
      await api.patch(`restaurant/orders/${id}/status/`, { status });
    } catch (err) {
      setError(errorText(err));
    }
    load();
  };

  return (
    <div className='container'>
      <div className='manage-head'>
        <h2 className='page-title'>Incoming Kitchen Orders</h2>
        <div className='row-actions'>
          <select className='status-select' value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
            <option value=''>All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
          </select>
          <button className='btn btn-outline' onClick={load}>↻ Refresh</button>
        </div>
      </div>
      {error && <p className='error' style={{ marginBottom: 16 }}>{error}</p>}
      {orders.length === 0 && <p className='empty'>No orders yet for your restaurant.</p>}
      {orders.map((o) => (
        <div key={o.id} className='order-card'>
          <div className='order-head'>
            <b>#{o.id} — {o.customer_name || o.customer} <span className='muted'>({o.phone})</span></b>
            <span className={`status ${o.status}`}>{o.status.replace(/_/g, ' ')}</span>
          </div>
          <p className='muted'>{dateTime(o.created_at)}</p>
          <StatusTimeline order={o} />
          <ul className='order-items'>
            {o.items.map((i, idx) => <li key={idx}>{i.item_name} × {i.quantity}</li>)}
          </ul>
          <p className='muted'>Deliver to: {o.address}</p>
          {o.rider_name ? (
            <p className='rider-assigned'>
              🛵 Rider: <b>{o.rider_name}</b> {o.rider_phone && `(${o.rider_phone})`}
              {o.rider_vehicle_number && ` · ${o.rider_vehicle_type} (${o.rider_vehicle_number})`}
            </p>
          ) : (
            o.status !== 'CANCELLED' && o.status !== 'DELIVERED' && (
              <p className='muted'>⏳ Waiting for a rider partner to accept pickup</p>
            )
          )}
          <p className='muted'>Payment: {o.payment_method_label}{o.payment_detail ? ` (${o.payment_detail})` : ''} - <b>
            {{ PAID: 'Paid', REFUNDED: 'Refunded', PENDING: 'Cash on Delivery' }[o.payment_status]}</b></p>
          <p className='order-total'>Total: Rs. {o.total} <small className='muted'>(GST Rs. {o.gst})</small></p>
          <div className='row-actions' style={{ marginTop: 10 }}>
            {o.status === 'PLACED' && <span className='muted'>Waiting for a rider to accept</span>}
            {o.status === 'RIDER_ACCEPTED' && (
              <button className='btn' onClick={() => setStatus(o.id, 'PREPARING')}>Start preparing</button>
            )}
            {o.status === 'PREPARING' && (
              <button className='btn' onClick={() => setStatus(o.id, 'OUT_FOR_DELIVERY')}>Send out for delivery</button>
            )}
            {['PLACED', 'RIDER_ACCEPTED', 'PREPARING'].includes(o.status) && (
              <button className='btn btn-danger' onClick={() => window.confirm(`Cancel order #${o.id}?`) && setStatus(o.id, 'CANCELLED')}>Cancel order</button>
            )}
            <button className='btn btn-outline' onClick={() => setBillOf(o)}>View Bill</button>
          </div>
        </div>
      ))}
      <Pagination page={page} count={count} pageSize={PAGE_SIZE} onChange={setPage} />
      {billOf && <BillModal order={billOf} onClose={() => setBillOf(null)} />}
    </div>
  );
}
