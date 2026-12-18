import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { errorText, loginForRole } from '../api';
import { useToast } from '../context/ToastContext';
import PasswordInput from '../components/PasswordInput';

// opened from the link in the reset email: /reset-password/<uid>/<token>?role=customer|restaurant|rider|admin
export default function ResetPassword() {
  const { uid, token } = useParams();
  const [params] = useSearchParams();
  const role = params.get('role') || 'customer';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { showToast } = useToast();

  const forgotPath = role === 'customer' ? '/forgot-password' : `/${role}/forgot-password`;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    try {
      await api.post('reset-password/', { uid, token, password });
      showToast('Password changed. Please login.');
      navigate(loginForRole(role));
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <form onSubmit={submit} className='form-card auth-card'>
      <h2>Set a new password</h2>
      <PasswordInput placeholder='New password (6+ characters)' value={password} onChange={(e) => setPassword(e.target.value)} autoComplete='new-password' />
      <PasswordInput placeholder='Confirm new password' value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete='new-password' />
      <button type='submit' className='btn btn-block'>Change password</button>
      {error && <p className='error'>{error}</p>}
      <p className='form-footer'><Link to={forgotPath}>Ask for a new link</Link></p>
    </form>
  );
}
