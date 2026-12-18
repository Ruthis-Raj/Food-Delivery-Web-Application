import { Navigate } from 'react-router-dom';
import { getRole, loginForRole } from '../api';

// role = 'customer' | 'restaurant' | 'rider' | 'admin'. Wrong or no login -> sent to the matching login page.
export default function ProtectedRoute({ children, role = 'customer' }) {
  const current = getRole();
  if (!sessionStorage.getItem('access') || current !== role) {
    return <Navigate to={loginForRole(role)} replace />;
  }
  return children;
}
