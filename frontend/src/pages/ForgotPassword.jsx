import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText, loginForRole } from '../api';

const ROLE_TITLES = {
  customer: 'Customer',
  restaurant: 'Restaurant Partner',
  rider: 'Rider Partner',
  admin: 'Admin',
};

export default function ForgotPassword({ role = 'customer' }) {
  const [identifier, setIdentifier] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setMessage(''); setBusy(true);
    try {
      const res = await api.post('forgot-password/', { identifier, role });
      setMessage(res.data.detail);
    } catch (err) {
      setError(err.response?.status === 429 ? 'Too many requests. Please try again after some time.' : errorText(err));
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className='form-card auth-card'>
      <h2>{ROLE_TITLES[role] || 'Customer'} - Forgot password</h2>
      <p className='muted'>Enter your username or email. We will email you a link to set a new password.</p>
      <input placeholder='Username or email' value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
      <button type='submit' className='btn btn-block' disabled={busy}>{busy ? 'Sending...' : 'Send reset link'}</button>
      {message && <p className='success-box'>{message}</p>}
      {error && <p className='error'>{error}</p>}
      <p className='form-footer'><Link to={loginForRole(role)}>← Back to login</Link></p>
    </form>
  );
}
