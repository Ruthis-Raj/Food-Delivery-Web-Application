import axios from 'axios';

// In production set VITE_API_URL (see .env.example). Locally it falls back to the Django dev server.
const BACKEND = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const api = axios.create({ baseURL: `${BACKEND}/api/` });

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('access');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const WRONG_LOGIN_MESSAGE = 'you have entered wrong password please enter the correct password';

export const DELIVERY_SLABS = [
  { range: '0 – 3 KM', charge: '₹20', km: 2 },
  { range: '3.1 – 6 KM', charge: '₹35', km: 4.5 },
  { range: '6.1 – 10 KM', charge: '₹50', km: 8 },
  { range: '10.1 – 12 KM', charge: '₹60', km: 11 },
  { range: '12.1 – 20 KM (Max 20 KM)', charge: '₹70 + ₹5/km', km: 13 },
];

export const getSavedLocation = () => {
  try {
    const raw = sessionStorage.getItem('customer_location');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const saveLocation = (loc) => sessionStorage.setItem('customer_location', JSON.stringify(loc));
export const clearLocation = () => sessionStorage.removeItem('customer_location');

// ---- who is logged in? (saved at login time) ----
// sessionStorage: closing the browser / tab logs you out, so the app opens on the login page.
export const getRole = () => sessionStorage.getItem('role'); // 'customer' | 'restaurant' | 'rider' | 'admin' | null

export const homeForRole = (role) => {
  if (role === 'restaurant') return '/restaurant/dashboard';
  if (role === 'rider') return '/rider/dashboard';
  if (role === 'admin') return '/dashboard';
  if (role === 'customer') return '/';
  return '/login';
};

export const loginForRole = (role) => {
  if (role === 'restaurant') return '/restaurant/login';
  if (role === 'rider') return '/rider/login';
  if (role === 'admin') return '/admin/login';
  return '/login';
};

export const saveLogin = (data) => {
  sessionStorage.setItem('access', data.access);
  sessionStorage.setItem('role', data.role);
  sessionStorage.setItem('username', data.username);
  sessionStorage.setItem('has_email', data.has_email ? '1' : '0');
  if (data.restaurant_id) sessionStorage.setItem('restaurant_id', String(data.restaurant_id));
  if (data.restaurant_name) sessionStorage.setItem('restaurant_name', data.restaurant_name);
};

export const clearLogin = () => {
  sessionStorage.removeItem('access');
  sessionStorage.removeItem('role');
  sessionStorage.removeItem('username');
  sessionStorage.removeItem('has_email');
  sessionStorage.removeItem('restaurant_id');
  sessionStorage.removeItem('restaurant_name');
};

// turns a Django error response into one readable line
export function errorText(err) {
  const data = err?.response?.data;
  if (!data) return 'Cannot reach the server. Is the backend running?';
  if (typeof data === 'string') return 'Something went wrong on the server.';
  if (data.detail) return data.detail;
  if (Array.isArray(data)) return data.join(' ');
  return Object.entries(data)
    .map(([k, v]) => {
      const text = Array.isArray(v) ? v.join(' ') : v;
      return k === 'non_field_errors' ? text : `${k}: ${text}`;
    })
    .join(' | ');
}

// list endpoints are paginated ({count, results}); this accepts both shapes
export const rows = (data) => (Array.isArray(data) ? data : data?.results || []);

export const dateTime = (iso) =>
  new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

// "14:30:00" -> "2:30 PM"
export function formatTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

export function passwordStrength(pw) {
  if (!pw) return { label: '', color: '' };
  let score = 0;
  if (pw.length >= 6) score++;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 2) return { label: 'Weak', color: '#dc2626' };
  if (score <= 3) return { label: 'Medium', color: '#d97706' };
  return { label: 'Strong', color: '#16a34a' };
}

// Builds the FormData the backend needs for image upload.
// The image is sent only if the restaurant picked a NEW file (so editing keeps the old photo).
export function toFormData(values, imageFile) {
  const fd = new FormData();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== null && value !== undefined) fd.append(key, value);
  });
  if (imageFile) fd.append('image', imageFile);
  return fd;
}

export default api;
