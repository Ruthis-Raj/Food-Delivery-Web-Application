import { useState } from 'react';
import { useNavigate, Link, Navigate } from 'react-router-dom';
import api, { getRole, homeForRole, saveLogin, errorText, WRONG_LOGIN_MESSAGE } from '../api';
import { useToast } from '../context/ToastContext';
import PasswordInput from '../components/PasswordInput';
import RoleAuthSwitch from '../components/RoleAuthSwitch';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { showToast } = useToast();

  const currentRole = getRole();
  if (currentRole) return <Navigate to={homeForRole(currentRole)} replace />;

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post('login/', { username, password });
      saveLogin(res.data);
      showToast('Login successfully');
      navigate('/');
    } catch (err) {
      const msg = err.response?.status === 401 ? WRONG_LOGIN_MESSAGE : errorText(err);
      setError(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <form onSubmit={handleLogin} className='form-card auth-card'>
      <div className='auth-head'>
        <h2>Customer Sign In</h2>
        <p className='muted'>Order fresh meals from restaurants near you</p>
      </div>
      <RoleAuthSwitch activeRole='customer' mode='login' />

      <label className='field-label'>Username</label>
      <input placeholder='Enter your username' value={username} onChange={(e) => setUsername(e.target.value)} required />

      <label className='field-label'>Password</label>
      <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete='current-password' />

      <p className='forgot-link'><Link to='/forgot-password'>Forgot password?</Link></p>
      <button type='submit' className='btn btn-block'>Sign In as Customer</button>
      {error && <p className='error'>{error}</p>}
      <p className='form-footer'>New to FoodExpress? <Link to='/register'>Create Customer Account</Link></p>
      <p className='form-footer small-link'><Link to='/admin/login'>Platform Admin Login</Link></p>
    </form>
  );
}
