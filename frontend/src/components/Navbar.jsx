import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { getRole, clearLogin, homeForRole, loginForRole } from '../api';

export default function Navbar() {
  const { cart, clearCart } = useCart();
  const navigate = useNavigate();
  const role = getRole();
  const username = sessionStorage.getItem('username');
  const count = cart.reduce((sum, c) => sum + c.qty, 0);

  const logout = () => {
    const prevRole = role;
    clearLogin();
    clearCart();
    navigate(loginForRole(prevRole));
  };

  return (
    <nav className='navbar'>
      <Link to={role ? homeForRole(role) : '/login'} className='brand'>
        <span className='brand-badge'>🍽️</span>
        Food<span>Express</span>
      </Link>
      <div className='nav-links'>
        {role === 'restaurant' ? (
          <>
            <Link to='/restaurant/dashboard'>Dashboard</Link>
            <Link to='/restaurant/menu'>Menu Items</Link>
            <Link to='/restaurant/orders'>Orders</Link>
            <Link to='/restaurant/settings'>Details &amp; Timings</Link>
            <Link to='/profile'>Account</Link>
            <button className='logout-btn' onClick={logout}>Logout ({username})</button>
          </>
        ) : role === 'rider' ? (
          <>
            <Link to='/rider/dashboard'>Deliveries</Link>
            <Link to='/profile'>Profile</Link>
            <button className='logout-btn' onClick={logout}>Logout ({username})</button>
          </>
        ) : role === 'admin' ? (
          <>
            <Link to='/dashboard'>Dashboard</Link>
            <Link to='/manage-orders'>All Orders</Link>
            <Link to='/coupons'>Coupons</Link>
            <Link to='/profile'>Account</Link>
            <button className='logout-btn' onClick={logout}>Logout (Admin)</button>
          </>
        ) : role === 'customer' ? (
          <>
            <Link to='/'>Explore</Link>
            <Link to='/cart'>Cart<span className='cart-badge'>{count}</span></Link>
            <Link to='/orders'>My Orders</Link>
            <Link to='/profile'>Profile</Link>
            <button className='logout-btn' onClick={logout}>Logout</button>
          </>
        ) : (
          <>
            <Link to='/login'>Customer</Link>
            <Link to='/restaurant/login'>Restaurant</Link>
            <Link to='/rider/login'>Rider</Link>
            <Link to='/register' className='nav-cta'>Sign Up</Link>
          </>
        )}
      </div>
    </nav>
  );
}
