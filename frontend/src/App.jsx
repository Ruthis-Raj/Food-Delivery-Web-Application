import { Routes, Route, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import { getRole, homeForRole } from './api';
import Home from './pages/Home';
import RestaurantPage from './pages/RestaurantPage';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import Login from './pages/Login';
import Register from './pages/Register';
import RestaurantLogin from './pages/RestaurantLogin';
import RestaurantRegister from './pages/RestaurantRegister';
import RestaurantDashboard from './pages/RestaurantDashboard';
import RestaurantMenu from './pages/RestaurantMenu';
import RestaurantOrders from './pages/RestaurantOrders';
import RestaurantSettings from './pages/RestaurantSettings';
import RiderLogin from './pages/RiderLogin';
import RiderRegister from './pages/RiderRegister';
import RiderDashboard from './pages/RiderDashboard';
import MyOrders from './pages/MyOrders';
import Profile from './pages/Profile';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import AdminLogin from './pages/AdminLogin';
import AdminDashboard from './pages/AdminDashboard';
import ManageOrders from './pages/ManageOrders';
import ManageCoupons from './pages/ManageCoupons';

// Customer pages: not logged in -> customer login page first; other roles -> their portal
function CustomerOnly({ children }) {
  const role = getRole();
  if (!sessionStorage.getItem('access') || !role) return <Navigate to='/login' replace />;
  if (role !== 'customer') return <Navigate to={homeForRole(role)} replace />;
  return children;
}

// Any logged-in person - used by the Profile / Account page
function AnyLogin({ children }) {
  if (!sessionStorage.getItem('access') || !getRole()) return <Navigate to='/login' replace />;
  return children;
}

export default function App() {
  return (
    <>
      <Navbar />
      <Routes>
        {/* customer side */}
        <Route path='/' element={<CustomerOnly><Home /></CustomerOnly>} />
        <Route path='/restaurant/:id' element={<CustomerOnly><RestaurantPage /></CustomerOnly>} />
        <Route path='/cart' element={<CustomerOnly><Cart /></CustomerOnly>} />
        <Route path='/checkout' element={<CustomerOnly><Checkout /></CustomerOnly>} />
        <Route path='/orders' element={<CustomerOnly><MyOrders /></CustomerOnly>} />
        <Route path='/login' element={<Login />} />
        <Route path='/register' element={<Register />} />
        <Route path='/forgot-password' element={<ForgotPassword role='customer' />} />

        {/* restaurant partner side */}
        <Route path='/restaurant/login' element={<RestaurantLogin />} />
        <Route path='/restaurant/register' element={<RestaurantRegister />} />
        <Route path='/restaurant/forgot-password' element={<ForgotPassword role='restaurant' />} />
        <Route path='/restaurant/dashboard' element={<ProtectedRoute role='restaurant'><RestaurantDashboard /></ProtectedRoute>} />
        <Route path='/restaurant/menu' element={<ProtectedRoute role='restaurant'><RestaurantMenu /></ProtectedRoute>} />
        <Route path='/restaurant/orders' element={<ProtectedRoute role='restaurant'><RestaurantOrders /></ProtectedRoute>} />
        <Route path='/restaurant/settings' element={<ProtectedRoute role='restaurant'><RestaurantSettings /></ProtectedRoute>} />

        {/* rider partner side */}
        <Route path='/rider/login' element={<RiderLogin />} />
        <Route path='/rider/register' element={<RiderRegister />} />
        <Route path='/rider/forgot-password' element={<ForgotPassword role='rider' />} />
        <Route path='/rider/dashboard' element={<ProtectedRoute role='rider'><RiderDashboard /></ProtectedRoute>} />

        {/* shared account & password reset */}
        <Route path='/profile' element={<AnyLogin><Profile /></AnyLogin>} />
        <Route path='/reset-password/:uid/:token' element={<ResetPassword />} />

        {/* platform admin side */}
        <Route path='/admin/login' element={<AdminLogin />} />
        <Route path='/admin/forgot-password' element={<ForgotPassword role='admin' />} />
        <Route path='/dashboard' element={<ProtectedRoute role='admin'><AdminDashboard /></ProtectedRoute>} />
        <Route path='/manage-orders' element={<ProtectedRoute role='admin'><ManageOrders /></ProtectedRoute>} />
        <Route path='/coupons' element={<ProtectedRoute role='admin'><ManageCoupons /></ProtectedRoute>} />

        <Route path='*' element={<Navigate to='/' replace />} />
      </Routes>
    </>
  );
}
