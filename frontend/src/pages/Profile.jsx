import { useEffect, useState } from 'react';
import api, { errorText, getRole } from '../api';
import { useToast } from '../context/ToastContext';
import PasswordInput from '../components/PasswordInput';
import MapPicker from '../components/MapPicker';

// Profile (customer) / Account (admin): edit name + phone + email, change password, saved addresses
export default function Profile() {
  const role = getRole();
  const isCustomer = role === 'customer';
  const isRider = role === 'rider';
  const { showToast } = useToast();

  const [info, setInfo] = useState(null);
  const [infoError, setInfoError] = useState('');
  const [pw, setPw] = useState({ old_password: '', new_password: '', confirm: '' });
  const [pwError, setPwError] = useState('');
  const [addresses, setAddresses] = useState([]);
  const [newAddr, setNewAddr] = useState(null); // null = form hidden

  const loadAddresses = () => api.get('addresses/').then((res) => setAddresses(res.data));

  useEffect(() => {
    api.get('profile/').then((res) => setInfo(res.data)).catch((err) => setInfoError(errorText(err)));
    if (isCustomer) loadAddresses();
  }, []);

  if (!info) return <p className='empty'>{infoError || 'Loading...'}</p>;

  const setField = (e) => setInfo({ ...info, [e.target.name]: e.target.value });

  const saveInfo = async (e) => {
    e.preventDefault();
    setInfoError('');
    try {
      const payload = {
        first_name: info.first_name, last_name: info.last_name, email: info.email, phone: info.phone,
      };
      if (isRider) {
        payload.vehicle_type = info.vehicle_type;
        payload.vehicle_number = info.vehicle_number;
        payload.emergency_contact = info.emergency_contact;
      }
      const res = await api.patch('profile/', payload);
      setInfo(res.data);
      sessionStorage.setItem('has_email', res.data.email ? '1' : '0');
      showToast('Profile saved');
    } catch (err) {
      setInfoError(errorText(err));
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setPwError('');
    if (pw.new_password !== pw.confirm) { setPwError('The two new passwords do not match.'); return; }
    try {
      await api.post('profile/change-password/', { old_password: pw.old_password, new_password: pw.new_password });
      setPw({ old_password: '', new_password: '', confirm: '' });
      showToast('Password changed');
    } catch (err) {
      setPwError(errorText(err));
    }
  };

  const saveAddress = async (e) => {
    e.preventDefault();
    try {
      await api.post('addresses/', {
        label: newAddr.label, address: newAddr.address, phone: newAddr.phone || info.phone || '',
        latitude: newAddr.lat != null ? Number(newAddr.lat.toFixed(6)) : null,
        longitude: newAddr.lng != null ? Number(newAddr.lng.toFixed(6)) : null,
      });
      showToast('Address saved');
      setNewAddr(null);
      loadAddresses();
    } catch (err) {
      showToast(errorText(err), 'error');
    }
  };

  const removeAddress = async (a) => {
    if (!window.confirm(`Delete the saved address "${a.label}"?`)) return;
    await api.delete(`addresses/${a.id}/`);
    loadAddresses();
  };

  const titleMap = {
    customer: 'My Profile',
    restaurant: 'Restaurant Partner Account',
    rider: 'Rider Partner Profile',
    admin: 'Admin Account',
  };

  return (
    <div className='container profile-page'>
      <h2 className='page-title'>{titleMap[role] || 'My Profile'}</h2>

      {!info.email && (
        <p className='warn-box'>
          ⚠ No email is saved on this account. Add one below, otherwise <b>Forgot password</b> will not work for you.
        </p>
      )}

      <form onSubmit={saveInfo} className='co-card'>
        <h3>Your details</h3>
        <label className='field-label'>Username (cannot be changed)</label>
        <input className='co-input' value={info.username} disabled />
        <div className='two-col'>
          <div>
            <label className='field-label'>First name</label>
            <input className='co-input' name='first_name' value={info.first_name} onChange={setField} />
          </div>
          <div>
            <label className='field-label'>Last name</label>
            <input className='co-input' name='last_name' value={info.last_name} onChange={setField} />
          </div>
        </div>
        <label className='field-label'>Email</label>
        <input className='co-input' type='email' name='email' value={info.email} onChange={setField} />
        {(isCustomer || isRider || role === 'restaurant') && (
          <>
            <label className='field-label'>Phone number</label>
            <input className='co-input' name='phone' inputMode='tel' value={info.phone} onChange={setField} />
          </>
        )}
        {isRider && (
          <>
            <div className='two-col'>
              <div>
                <label className='field-label'>Vehicle Type</label>
                <select className='co-input' name='vehicle_type' value={info.vehicle_type || ''} onChange={setField}>
                  <option>Motorcycle / Bike</option>
                  <option>Scooter</option>
                  <option>Electric Bike</option>
                  <option>Bicycle</option>
                </select>
              </div>
              <div>
                <label className='field-label'>Vehicle Number</label>
                <input className='co-input' name='vehicle_number' value={info.vehicle_number || ''} onChange={setField} />
              </div>
            </div>
            <label className='field-label'>Emergency Contact Phone</label>
            <input className='co-input' name='emergency_contact' inputMode='tel' value={info.emergency_contact || ''} onChange={setField} />
          </>
        )}
        {infoError && <p className='error'>{infoError}</p>}
        <button type='submit' className='btn' style={{ marginTop: 14 }}>Save details</button>
      </form>

      <form onSubmit={changePassword} className='co-card pw-form'>
        <h3>Change password</h3>
        <PasswordInput name='old' placeholder='Current password' value={pw.old_password}
                       onChange={(e) => setPw({ ...pw, old_password: e.target.value })} autoComplete='current-password' />
        <PasswordInput name='new' placeholder='New password (6+ characters)' value={pw.new_password}
                       onChange={(e) => setPw({ ...pw, new_password: e.target.value })} autoComplete='new-password' />
        <PasswordInput name='confirm' placeholder='Confirm new password' value={pw.confirm}
                       onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete='new-password' />
        {pwError && <p className='error'>{pwError}</p>}
        <button type='submit' className='btn'>Change password</button>
      </form>

      {isCustomer && (
        <section className='co-card'>
          <div className='manage-head'>
            <h3>Saved addresses</h3>
            <button className='btn' onClick={() => setNewAddr({ label: 'Home', address: '', lat: null, lng: null, phone: '' })}>+ Add address</button>
          </div>
          {addresses.length === 0 && !newAddr && <p className='muted'>No saved addresses yet. They appear at checkout so you never retype them.</p>}
          {addresses.map((a) => (
            <div key={a.id} className='addr-row'>
              <div>
                <span className='pill open' style={{ marginLeft: 0 }}>{a.label}</span>
                <p>{a.address}</p>
                {a.phone && <p className='muted'>📞 {a.phone}</p>}
              </div>
              <button className='btn btn-danger' onClick={() => removeAddress(a)}>Delete</button>
            </div>
          ))}

          {newAddr && (
            <form onSubmit={saveAddress} className='crud-form'>
              <h3>New address</h3>
              <select className='co-input' value={newAddr.label} onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })}>
                <option>Home</option><option>Work</option><option>Other</option>
              </select>
              <MapPicker onPick={({ address, lat, lng }) => setNewAddr((n) => ({ ...n, address, lat, lng }))} />
              <textarea className='co-input' rows={3} placeholder='Door no., street, landmark...' required
                        value={newAddr.address} onChange={(e) => setNewAddr({ ...newAddr, address: e.target.value })} />
              <input className='co-input' placeholder='Phone for this address (optional)' inputMode='tel'
                     value={newAddr.phone} onChange={(e) => setNewAddr({ ...newAddr, phone: e.target.value })} />
              <div className='form-actions'>
                <button type='submit' className='btn'>Save address</button>
                <button type='button' className='btn btn-outline' onClick={() => setNewAddr(null)}>Cancel</button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
