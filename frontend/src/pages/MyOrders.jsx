import { useEffect, useState } from 'react';
import api, { dateTime, errorText, rows } from '../api';
import { useToast } from '../context/ToastContext';
import usePolling from '../hooks/usePolling';
import Pagination from '../components/Pagination';
import StatusTimeline from '../components/StatusTimeline';
import BillModal from '../components/Bill';

const PAGE_SIZE = 8;

function ReviewForm({ order, onSaved }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (!rating) { setError('Please choose 1 to 5 stars.'); return; }
    try {
      const res = await api.post(`orders/${order.id}/review/`, { rating, comment });
      onSaved(res.data);
    } catch (err) { setError(errorText(err)); }
  };
  return (
    <form onSubmit={submit} className='review-form'>
      <b>Rate this order</b>
      <div className='star-pick'>
        {[1, 2, 3, 4, 5].map((n) => (
          <button type='button' key={n} className={n <= rating ? 'star on' : 'star'} onClick={() => setRating(n)} aria-label={`${n} star`}>★</button>
        ))}
      </div>
      <input className='co-input' placeholder='Write a short review (optional)' maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} />
      {error && <p className='error'>{error}</p>}
      <button type='submit' className='btn'>Submit review</button>
    </form>
  );
}

export default function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [billOf, setBillOf] = useState(null);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  const load = (p = page) =>
    api.get('orders/', { params: { page: p } })
      .then((res) => { setOrders(rows(res.data)); setCount(res.data.count ?? 0); })
      .catch((err) => setError(errorText(err)));

  useEffect(() => { load(page); }, [page]);
  usePolling(() => load(page));

  const replace = (updated) => setOrders((list) => list.map((o) => (o.id === updated.id ? updated : o)));

  const cancel = async (o) => {
    if (!window.confirm(`Cancel order #${o.id}?${o.payment_status === 'PAID' ? ' Your payment will be refunded.' : ''}`)) return;
    try {
      const res = await api.post(`orders/${o.id}/cancel/`);
      replace(res.data);
      showToast('Order cancelled');
    } catch (err) {
      showToast(errorText(err), 'error');
      load();   // the admin may have just started preparing it
    }
  };

  return (
    <div className='container'>
      <h2 className='page-title'>My orders</h2>
      {error && <p className='error'>{error}</p>}
      {!error && orders.length === 0 && <p className='empty'>No orders yet.</p>}
      {orders.map((o) => (
        <div key={o.id} className='order-card'>
          <div className='order-head'>
            <b>#{o.id} {o.restaurant_name}</b>
            <span className={`status ${o.status}`}>{o.status.replace(/_/g, ' ')}</span>
          </div>
          <p className='muted'>{dateTime(o.created_at)}</p>

          <StatusTimeline order={o} />

          <ul className='order-items'>
            {o.items.map((i, idx) => (
              <li key={idx}>{i.item_name} x {i.quantity}</li>
            ))}
          </ul>
          <p className='muted'>Deliver to: {o.address}</p>
          {o.rider_name && (
            <p className='rider-assigned'>
              🛵 Delivery Partner: <b>{o.rider_name}</b> {o.rider_phone && `· ${o.rider_phone}`}
              {o.rider_vehicle_number && ` · ${o.rider_vehicle_type} (${o.rider_vehicle_number})`}
            </p>
          )}
          <p className='muted'>
            Payment: {o.payment_method_label}{o.payment_detail ? ` (${o.payment_detail})` : ''} - <b>
              {{ PAID: 'Paid', REFUNDED: 'Refunded', PENDING: 'Pay on delivery' }[o.payment_status]}</b>
          </p>
          {o.payment_ref && <p className='muted'>Transaction ID: {o.payment_ref}</p>}
          <p className='order-total'>Total: Rs. {o.total} <small className='muted'>(incl. GST Rs. {o.gst})</small></p>

          <div className='row-actions' style={{ marginTop: 10 }}>
            <button className='btn btn-outline' onClick={() => setBillOf(o)}>View bill</button>
            {o.can_cancel && <button className='btn btn-danger' onClick={() => cancel(o)}>Cancel order</button>}
          </div>

          {o.can_review && <ReviewForm order={o} onSaved={(updated) => { replace(updated); showToast('Thanks for your review!'); }} />}
          {o.review && (
            <p className='your-review'>Your rating: <span className='stars'>{'★'.repeat(o.review.rating)}{'☆'.repeat(5 - o.review.rating)}</span>
              {o.review.comment && <> — “{o.review.comment}”</>}</p>
          )}
        </div>
      ))}
      <Pagination page={page} count={count} pageSize={PAGE_SIZE} onChange={setPage} />
      {billOf && <BillModal order={billOf} onClose={() => setBillOf(null)} />}
    </div>
  );
}
