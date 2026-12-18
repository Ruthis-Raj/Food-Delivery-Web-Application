import { useEffect, useState } from 'react';
import api from '../api';

export default function useAvailability({ username, email, phone }) {
  const [status, setStatus] = useState({ username_taken: false, email_taken: false, phone_taken: false });

  useEffect(() => {
    const u = (username || '').trim();
    const e = (email || '').trim();
    const p = (phone || '').trim();
    if (!u && !e && !p) return;

    const timer = setTimeout(() => {
      api.get('check-availability/', { params: { username: u, email: e, phone: p } })
        .then((res) => setStatus(res.data))
        .catch(() => {});
    }, 350);

    return () => clearTimeout(timer);
  }, [username, email, phone]);

  return status;
}
