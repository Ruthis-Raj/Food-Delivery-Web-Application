import { useState } from 'react';
import { useNavigate, Link, Navigate } from 'react-router-dom';
import api, { getRole, homeForRole, saveLogin, errorText, WRONG_LOGIN_MESSAGE } from '../api';
import { useToast } from '../context/ToastContext';
import PasswordInput from '../components/PasswordInput';
import RoleAuthSwitch from '../components/RoleAuthSwitch';

export default function RiderLogin() {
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
      const res = await api.post('rider/login/', { username, password });
      saveLogin(res.data);
      showToast('Rider partner signed in');
      navigate('/rider/dashboard');
    } catch (err) {
      const msg = err.response?.status === 401 ? WRONG_LOGIN_MESSAGE : errorText(err);
      setError(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <form onSubmit={handleLogin} className='form-card auth-card rider-card'>
      <div className='auth-head'>
        <span className='role-pill rider'>Rider Partner</span>
        <h2>Rider Sign In</h2>
        <p className='muted'>Go online, accept nearby pickups &amp; track your delivery earnings</p>
      </div>
      <RoleAuthSwitch activeRole='rider' mode='login' />

      <label className='field-label'>Rider Username</label>
      <input placeholder='Enter rider username' value={username} onChange={(e) => setUsername(e.target.value)} required />

      <label className='field-label'>Password</label>
      <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete='current-password' />

      <p className='forgot-link'><Link to='/rider/forgot-password'>Forgot password?</Link></p>
      <button type='submit' className='btn btn-block'>Sign In as Rider</button>
      {error && <p className='error'>{error}</p>}
      <p className='form-footer'>Want to deliver with FoodExpress? <Link to='/rider/register'>Register as Rider</Link></p>
    </form>
  );
}
