import { useState } from 'react';
import { useNavigate, Link, Navigate } from 'react-router-dom';
import api, { errorText, getRole, homeForRole, passwordStrength } from '../api';
import { useToast } from '../context/ToastContext';
import PasswordInput from '../components/PasswordInput';
import RoleAuthSwitch from '../components/RoleAuthSwitch';
import MapPicker from '../components/MapPicker';
import useAvailability from '../hooks/useAvailability';

export default function RestaurantRegister() {
  const [form, setForm] = useState({
    first_name: '', username: '', email: '', phone: '', password: '', confirm: '',
    restaurant_name: '', cuisine: '', kitchen_address: '', fssai_license: '',
    latitude: null, longitude: null,
  });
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
      await api.post('restaurant/register/', {
        username: form.username.trim(),
        first_name: form.first_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        restaurant_name: form.restaurant_name.trim(),
        cuisine: form.cuisine.trim() || 'South Indian',
        kitchen_address: form.kitchen_address.trim(),
        latitude: form.latitude != null ? Number(form.latitude.toFixed(6)) : null,
        longitude: form.longitude != null ? Number(form.longitude.toFixed(6)) : null,
        fssai_license: form.fssai_license.trim(),
      });
      showToast('Restaurant registered! Sign in to post dishes & meal timings.');
      navigate('/restaurant/login');
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <form onSubmit={handleRegister} className='form-card auth-card partner-card'>
      <div className='auth-head'>
        <span className='role-pill restaurant'>Restaurant Partner</span>
        <h2>Register your Restaurant</h2>
        <p className='muted'>Only registered restaurants can post food items &amp; meal timings</p>
      </div>
      <RoleAuthSwitch activeRole='restaurant' mode='register' />

      <label className='field-label'>Owner / Manager Name</label>
      <input name='first_name' placeholder='Full Name' value={form.first_name} onChange={setField} required />

      <div className='label-row'>
        <label className='field-label'>Username</label>
        {form.username.trim() && (
          <span className={avail.username_taken ? 'hint-bad' : 'hint-ok'}>
            {avail.username_taken ? '✕ Already taken' : '✓ Available'}
          </span>
        )}
      </div>
      <input name='username' className={avail.username_taken ? 'input-err' : ''} placeholder='Partner username'
             value={form.username} onChange={setField} required />

      <div className='label-row'>
        <label className='field-label'>Email Address</label>
        {form.email && (
          <span className={avail.email_taken || !emailValid ? 'hint-bad' : 'hint-ok'}>
            {avail.email_taken ? '✕ Already registered' : emailValid ? '✓ Valid' : 'Enter valid email'}
          </span>
        )}
      </div>
      <input name='email' type='email' className={avail.email_taken ? 'input-err' : ''} placeholder='kitchen@example.com'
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

      <div className='onboard-box restaurant-box'>
        <h4>Restaurant Registration Details</h4>
        <label className='field-label'>Restaurant Name</label>
        <input name='restaurant_name' placeholder='e.g. Spice Garden' value={form.restaurant_name} onChange={setField} required />

        <label className='field-label'>Cuisine Type</label>
        <input name='cuisine' placeholder='e.g. South Indian, Biryani, Chinese' value={form.cuisine} onChange={setField} required />

        <label className='field-label'>Kitchen Address</label>
        <textarea name='kitchen_address' rows={2} placeholder='Door no, street, area, city'
                  value={form.kitchen_address} onChange={setField} required />

        <label className='field-label'>Pin Kitchen Location (used for distance delivery charges)</label>
        <MapPicker onPick={({ address, lat, lng }) => setForm((f) => ({
          ...f,
          kitchen_address: f.kitchen_address || address,
          latitude: lat,
          longitude: lng,
        }))} />

        <label className='field-label'>FSSAI 14-Digit License (optional)</label>
        <input name='fssai_license' maxLength={14} placeholder='e.g. 65729153056789'
               value={form.fssai_license} onChange={setField} />
      </div>

      <button type='submit' className='btn btn-block'>Register Restaurant Partner</button>
      {error && <p className='error'>{error}</p>}
      <p className='form-footer'>Already registered? <Link to='/restaurant/login'>Restaurant Sign In</Link></p>
    </form>
  );
}
