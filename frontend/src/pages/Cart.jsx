import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';

export default function Cart() {
  const { cart, changeQty, total } = useCart();

  if (cart.length === 0) {
    return (
      <div className='empty'>
        <span className='big'>🛒</span>
        Your cart is empty.
        <div style={{ marginTop: 16 }}>
          <Link to='/' className='btn'>Browse restaurants</Link>
        </div>
      </div>
    );
  }

  return (
    <div className='container'>
      <h2 className='page-title'>Your cart</h2>
      {cart.map((c) => (
        <div key={c.id} className='cart-row'>
          <div>
            <div className='cart-name'>{c.name}</div>
            <div className='muted'>Rs. {c.price} each</div>
          </div>
          <div className='qty-box'>
            <button className='qty-btn' onClick={() => changeQty(c.id, -1)}>-</button>
            <span className='qty-num'>{c.qty}</span>
            <button className='qty-btn' onClick={() => changeQty(c.id, 1)}>+</button>
          </div>
        </div>
      ))}
      <div className='cart-total'>
        <div>
          <h3>Food total: Rs. {total}</h3>
          <p className='muted'>Delivery fee, coupon and 18% GST (CGST 9% + SGST 9%) are shown at checkout.</p>
        </div>
        <Link to='/checkout' className='btn'>Proceed to checkout</Link>
      </div>
    </div>
  );
}
