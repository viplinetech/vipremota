import React from 'react';
import { Navigate } from 'react-router-dom';

// Guards admin routes at the route level, before the page ever mounts - 
// avoids the flash-of-protected-content that an in-component useEffect
// redirect allows for one render cycle.
export default function AdminProtectedRoute({ children }) {
  const isAdmin = localStorage.getItem('vr-admin-auth') === 'true';
  if (!isAdmin) return <Navigate to="/admin/login" replace />;
  return children;
}
