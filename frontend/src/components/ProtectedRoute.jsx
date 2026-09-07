import React from 'react';
import { Navigate } from 'react-router-dom';

// Guards user/influencer routes at the route level, before the page ever
// mounts - avoids the flash-of-protected-content that an in-component
// useEffect redirect allows for one render cycle.
export default function ProtectedRoute({ children }) {
  const token = localStorage.getItem('vr-token');
  if (!token) return <Navigate to="/login" replace />;
  return children;
}
