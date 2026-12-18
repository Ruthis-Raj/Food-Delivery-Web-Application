import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api, { saveLogin, errorText, WRONG_LOGIN_MESSAGE } from '../api';
import { useToast } from '../context/ToastContext';
import PasswordInput from '../components/PasswordInput';

export default function AdminLogin() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { showToast } = useToast();

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post('admin/login/', { username, password });
      saveLogin(res.data);
      showToast('Login successfully');
      navigate('/dashboard');
    } catch (err) {
      const msg = err.response?.status === 401 ? WRONG_LOGIN_MESSAGE : errorText(err);
      setError(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <form onSubmit={handleLogin} className='form-card admin-card'>
      <h2>Platform Admin Login</h2>
      <p className='muted'>Oversee platform orders and manage coupons. Restaurants manage their own menus and meal timings.</p>
      <input placeholder='Admin username' value={username} onChange={(e) => setUsername(e.target.value)} required />
      <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete='current-password' />
      <p className='forgot-link'><Link to='/admin/forgot-password'>Forgot password?</Link></p>
      <button type='submit' className='btn btn-block'>Login as admin</button>
      {error && <p className='error'>{error}</p>}
      <p className='form-footer'>Not an admin? <Link to='/login'>Customer login</Link></p>
    </form>
  );
}
