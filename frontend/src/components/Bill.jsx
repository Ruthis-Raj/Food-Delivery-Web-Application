import { dateTime } from '../api';

// The tax invoice: customer details, items, price details, CGST 9% + SGST 9% (= 18% GST) and the final total.
export function Bill({ order }) {
  const paid = { PAID: 'Paid', REFUNDED: 'Refunded', PENDING: 'Pay on delivery' }[order.payment_status];
  return (
    <div className='bill-sheet'>
      <h2>Food<span>Express</span></h2>
      <p className='bill-sub'>Tax Invoice</p>
      <div className='bill-meta'>
        <div><small>Order no.</small><b>#{order.id}</b></div>
        <div><small>Date</small><b>{dateTime(order.created_at)}</b></div>
        <div><small>Restaurant</small><b>{order.restaurant_name}</b></div>
        <div><small>Customer name</small><b>{order.customer_name || order.customer}</b></div>
        <div><small>Customer ID</small><b>{order.customer_id}</b></div>
        <div><small>Contact number</small><b>{order.phone}</b></div>
      </div>
      <p className='bill-addr'><small>Deliver to</small> {order.address}</p>

      <div className='bill-table-wrap'>
        <table className='bill-table'>
          <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
          <tbody>
            {order.items.map((i, idx) => (
              <tr key={idx}>
                <td>{i.item_name}</td><td>{i.quantity}</td><td>Rs. {i.price}</td>
                <td>Rs. {(Number(i.price) * i.quantity).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className='bill-lines'>
        <div><span>Food total</span><span>Rs. {order.subtotal}</span></div>
        {Number(order.discount) > 0 && <div className='discount'><span>Coupon {order.coupon_code}</span><span>- Rs. {order.discount}</span></div>}
        <div>
          <span>Delivery fee{order.distance_km != null ? ` (${order.distance_km} km)` : ''}</span>
          <span>Rs. {order.delivery_fee}</span>
        </div>
        <div><span>CGST (9%)</span><span>Rs. {order.cgst}</span></div>
        <div><span>SGST (9%)</span><span>Rs. {order.sgst}</span></div>
        <div className='sub'><span>Total GST (18%)</span><span>Rs. {order.gst}</span></div>
        <div className='grand'><span>Final total</span><span>Rs. {order.total}</span></div>
      </div>
      <p className='bill-pay'>
        Payment: {order.payment_method_label}{order.payment_detail ? ` (${order.payment_detail})` : ''} — <b>{paid}</b>
        {order.payment_ref ? ` | Txn: ${order.payment_ref}` : ''}
      </p>
      <p className='bill-thanks'>Thank you for ordering with FoodExpress!</p>
    </div>
  );
}

// the bill in a pop-up with a Print button
export default function BillModal({ order, onClose }) {
  return (
    <div className='modal-overlay' onClick={onClose}>
      <div className='modal-box' onClick={(e) => e.stopPropagation()}>
        <Bill order={order} />
        <div className='modal-actions no-print'>
          <button className='btn' onClick={() => window.print()}>🖨 Print / Save as PDF</button>
          <button className='btn btn-outline' onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
