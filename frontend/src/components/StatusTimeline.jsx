import { dateTime } from '../api';

const STEPS = [
  ['PLACED', 'Order Placed'],
  ['RIDER_ACCEPTED', 'Order Accepted'],
  ['PREPARING', 'Preparing'],
  ['OUT_FOR_DELIVERY', 'Out for Delivery'],
  ['DELIVERED', 'Food Delivered'],
];

// The order's progress as a timeline; the time comes from the status history saved by the server.
export default function StatusTimeline({ order }) {
  const when = {};
  (order.history || []).forEach((h) => { when[h.status] = h.created_at; });
  const steps = order.status === 'CANCELLED'
    ? [STEPS[0], ['CANCELLED', 'Cancelled']]
    : STEPS;
  const reached = steps.findIndex(([key]) => key === order.status);

  return (
    <ol className='timeline'>
      {steps.map(([key, label], idx) => {
        const done = when[key] || idx <= reached;
        const cls = `${done ? 'done' : ''} ${idx === reached ? 'current' : ''} ${key === 'CANCELLED' ? 'cancelled' : ''}`;
        return (
          <li key={key} className={cls}>
            <span className='dot'>{key === 'CANCELLED' ? '✖' : done ? '✔' : ''}</span>
            <b>{label}</b>
            <small>{when[key] ? dateTime(when[key]) : ''}</small>
          </li>
        );
      })}
    </ol>
  );
}
