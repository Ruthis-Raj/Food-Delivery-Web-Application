import { useState } from 'react';
import { useNavigate, Link, Navigate } from 'react-router-dom';
import api, { getRole, homeForRole, saveLogin, errorText, WRONG_LOGIN_MESSAGE } from '../api';
import { useToast } from '../context/ToastContext';
import PasswordInput from '../components/PasswordInput';
import RoleAuthSwitch from '../components/RoleAuthSwitch';

export default function RestaurantLogin() {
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
      const res = await api.post('restaurant/login/', { username, password });
      saveLogin(res.data);
      showToast('Restaurant partner signed in');
      navigate('/restaurant/dashboard');
    } catch (err) {
      const msg = err.response?.status === 401 ? WRONG_LOGIN_MESSAGE : errorText(err);
      setError(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <form onSubmit={handleLogin} className='form-card auth-card partner-card'>
      <div className='auth-head'>
        <span className='role-pill restaurant'>Restaurant Partner</span>
        <h2>Restaurant Sign In</h2>
        <p className='muted'>Manage your food menu, breakfast/lunch/dinner slots &amp; live orders</p>
      </div>
      <RoleAuthSwitch activeRole='restaurant' mode='login' />

      <label className='field-label'>Partner Username</label>
      <input placeholder='Enter restaurant username' value={username} onChange={(e) => setUsername(e.target.value)} required />

      <label className='field-label'>Password</label>
      <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete='current-password' />

      <p className='forgot-link'><Link to='/restaurant/forgot-password'>Forgot password?</Link></p>
      <button type='submit' className='btn btn-block'>Sign In as Restaurant</button>
      {error && <p className='error'>{error}</p>}
      <p className='form-footer'>New kitchen partner? <Link to='/restaurant/register'>Register your Restaurant</Link></p>
    </form>
  );
}
