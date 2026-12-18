import { Link } from 'react-router-dom';

const ROLES = [
  { key: 'customer', label: 'Customer', icon: '🛍️', login: '/login', register: '/register' },
  { key: 'rider', label: 'Rider Partner', icon: '🛵', login: '/rider/login', register: '/rider/register' },
  { key: 'restaurant', label: 'Restaurant', icon: '🏪', login: '/restaurant/login', register: '/restaurant/register' },
];

export default function RoleAuthSwitch({ activeRole, mode }) {
  return (
    <div className='role-switch'>
      {ROLES.map((r) => (
        <Link
          key={r.key}
          to={mode === 'register' ? r.register : r.login}
          className={activeRole === r.key ? 'role-tab active' : 'role-tab'}
        >
          <span className='role-tab-icon'>{r.icon}</span>
          <span>{r.label}</span>
        </Link>
      ))}
    </div>
  );
}
