import { useState } from 'react';
import { useNavigate, Link, Navigate } from 'react-router-dom';
import api, { errorText, getRole, homeForRole, passwordStrength } from '../api';
import { useToast } from '../context/ToastContext';
import PasswordInput from '../components/PasswordInput';
import RoleAuthSwitch from '../components/RoleAuthSwitch';
import useAvailability from '../hooks/useAvailability';

export default function Register() {
  const [form, setForm] = useState({ username: '', first_name: '', email: '', phone: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { showToast } = useToast();
  const avail = useAvailability(form);

  const currentRole = getRole();
  if (currentRole) return <Navigate to={homeForRole(currentRole)} replace />;

  const setField = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const strength = passwordStrength(form.password);
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email);
  const phoneValid = /^[0-9]{10}$/.test(form.phone.replace(/\s+/g, ''));

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('Password and Confirm Password do not match.');
      return;
    }
    try {
      await api.post('register/', {
        username: form.username.trim(),
        first_name: form.first_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      });
      showToast('Customer account registered! Please sign in.');
      navigate('/login');
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <form onSubmit={handleRegister} className='form-card auth-card'>
      <div className='auth-head'>
        <h2>Create Customer Account</h2>
        <p className='muted'>Join FoodExpress to order breakfast, lunch &amp; dinner</p>
      </div>
      <RoleAuthSwitch activeRole='customer' mode='register' />

      <label className='field-label'>Full Name</label>
      <input name='first_name' placeholder='Your full name (shown on bill)' value={form.first_name} onChange={setField} required />

      <div className='label-row'>
        <label className='field-label'>Username</label>
        {form.username.trim() && (
          <span className={avail.username_taken ? 'hint-bad' : 'hint-ok'}>
            {avail.username_taken ? '✕ Already taken' : '✓ Available'}
          </span>
        )}
      </div>
      <input name='username' className={avail.username_taken ? 'input-err' : ''} placeholder='Choose a username'
             value={form.username} onChange={setField} required />

      <div className='label-row'>
        <label className='field-label'>Email Address</label>
        {form.email && (
          <span className={avail.email_taken || !emailValid ? 'hint-bad' : 'hint-ok'}>
            {avail.email_taken ? '✕ Already registered' : emailValid ? '✓ Valid' : 'Enter valid email'}
          </span>
        )}
      </div>
      <input name='email' type='email' className={avail.email_taken ? 'input-err' : ''} placeholder='name@example.com'
             value={form.email} onChange={setField} required />

      <div className='label-row'>
        <label className='field-label'>Mobile Phone (+91)</label>
        {form.phone && (
          <span className={avail.phone_taken || !phoneValid ? 'hint-bad' : 'hint-ok'}>
            {avail.phone_taken ? '✕ Already registered' : phoneValid ? '✓ Valid' : '10 digits'}
          </span>
        )}
      </div>
      <div className='phone-group'>
        <span className='phone-prefix'>+91</span>
        <input name='phone' inputMode='tel' className={avail.phone_taken ? 'input-err' : ''}
               placeholder='9876543210' value={form.phone} onChange={setField} required />
      </div>

      <div className='label-row'>
        <label className='field-label'>Password</label>
        {strength.label && <span style={{ fontSize: '0.78rem', fontWeight: 600, color: strength.color }}>Strength: {strength.label}</span>}
      </div>
      <PasswordInput name='password' placeholder='Password (6+ characters)' value={form.password} onChange={setField} autoComplete='new-password' />

      <label className='field-label'>Confirm Password</label>
      <PasswordInput name='confirm' placeholder='Re-enter password' value={form.confirm} onChange={setField} autoComplete='new-password' />

      <button type='submit' className='btn btn-block'>Register Customer</button>
      {error && <p className='error'>{error}</p>}
      <p className='form-footer'>Already have a customer account? <Link to='/login'>Sign In</Link></p>
    </form>
  );
}
