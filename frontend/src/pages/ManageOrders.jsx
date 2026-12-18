import { useEffect, useState } from 'react';
import api, { dateTime, errorText, rows } from '../api';
import Pagination from '../components/Pagination';
import StatusTimeline from '../components/StatusTimeline';
import BillModal from '../components/Bill';

const STATUSES = ['PLACED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'];
const PAGE_SIZE = 8;

export default function ManageOrders() {
  const [orders, setOrders] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const [billOf, setBillOf] = useState(null);
  const [error, setError] = useState('');

  const load = () =>
    api.get('admin/orders/', { params: { page, ...(filter ? { status: filter } : {}) } })
      .then((res) => { setOrders(rows(res.data)); setCount(res.data.count ?? 0); })
      .catch((err) => setError(errorText(err)));

  useEffect(() => { load(); }, [page, filter]);

  const setStatus = async (id, status) => {
    setError('');
    try {
      await api.patch(`admin/orders/${id}/status/`, { status });
    } catch (err) {
      setError(errorText(err));
    }
    load();
  };

  return (
    <div className='container'>
      <div className='manage-head'>
        <h2 className='page-title'>All customer orders</h2>
        <select className='status-select' value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          <option value=''>All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
        </select>
      </div>
      {error && <p className='error' style={{ marginBottom: 16 }}>{error}</p>}
      {orders.length === 0 && <p className='empty'>No orders found.</p>}
      {orders.map((o) => (
        <div key={o.id} className='order-card'>
          <div className='order-head'>
            <b>#{o.id} {o.restaurant_name} <span className='muted'>by {o.customer_name || o.customer} (ID {o.customer_id})</span></b>
            <select value={o.status} onChange={(e) => setStatus(o.id, e.target.value)} className='status-select'
                    disabled={o.status === 'CANCELLED'}>
              {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          <p className='muted'>{dateTime(o.created_at)}</p>
          <StatusTimeline order={o} />
          <ul className='order-items'>
            {o.items.map((i, idx) => <li key={idx}>{i.item_name} x {i.quantity}</li>)}
          </ul>
          <p className='muted'>Deliver to: {o.address} | Phone: {o.phone}</p>
          {o.latitude != null && (
            <p className='muted'>
              <a className='map-link' target='_blank' rel='noreferrer'
                 href={`https://www.openstreetmap.org/?mlat=${o.latitude}&mlon=${o.longitude}#map=17/${o.latitude}/${o.longitude}`}>
                📍 View delivery spot on map
              </a>
            </p>
          )}
          <p className='muted'>Payment: {o.payment_method_label}{o.payment_detail ? ` (${o.payment_detail})` : ''} - <b>
            {{ PAID: 'Paid', REFUNDED: 'Refunded', PENDING: 'Collect cash on delivery' }[o.payment_status]}</b>{o.payment_ref ? ` | Txn: ${o.payment_ref}` : ''}</p>
          <p className='order-total'>Total: Rs. {o.total} <small className='muted'>(GST Rs. {o.gst})</small></p>
          <button className='btn btn-outline' onClick={() => setBillOf(o)}>View bill</button>
        </div>
      ))}
      <Pagination page={page} count={count} pageSize={PAGE_SIZE} onChange={setPage} />
      {billOf && <BillModal order={billOf} onClose={() => setBillOf(null)} />}
    </div>
  );
}
