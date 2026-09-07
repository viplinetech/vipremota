const jwt = require('jsonwebtoken');
const supabase = require('../config/db');

// Admin auth middleware (separate from user auth) — validates against admin_users
// JWTs, not the users table. Never mix this up with protect (backend/middleware/auth.js),
// since an admin id does not exist in the users table.
const adminProtect = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ message: 'No token. Admin access denied.' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded.isAdmin) return res.status(403).json({ message: 'Not an admin account.' });

    // Revoke any token issued before this account's password was last
    // changed - a JWT is otherwise stateless and stays valid for its full
    // 12h life no matter what happens to the account, so without this, a
    // password change wouldn't actually kill any OTHER already-issued
    // token for the same admin (another browser, another device, a stolen
    // token). password_changed_at is stamped by
    // adminManagementController.js's changeOwnPassword/resetAdminPassword.
    const { data: admin, error } = await supabase
      .from('admin_users')
      .select('is_active, password_changed_at, permissions, role')
      .eq('id', decoded.id)
      .single();
    if (error || !admin) return res.status(401).json({ message: 'Admin account no longer exists. Please log in again.' });
    if (admin.is_active === false) return res.status(403).json({ message: 'This admin account has been deactivated.' });
    if (admin.password_changed_at) {
      const changedAtSec = Math.floor(new Date(admin.password_changed_at).getTime() / 1000);
      if (typeof decoded.iat === 'number' && decoded.iat < changedAtSec) {
        return res.status(401).json({ message: 'Your password was changed. Please log in again.' });
      }
    }

    // role/permissions are read live from the DB on every request, not
    // trusted from the JWT payload - a JWT is otherwise stateless and
    // stays valid for its full 12h life no matter what happens to the
    // account afterward, so without this a superadmin revoking a
    // sub-admin's section access (or demoting a superadmin) would not take
    // effect until that sub-admin's already-issued token naturally expired.
    req.admin = { ...decoded, role: admin.role, permissions: admin.permissions };
    next();
  } catch (err) {
    res.status(401).json({ message: 'Invalid admin token.' });
  }
};

// Restricts a route to superadmins only — used for admin-management routes
// (creating/editing/deleting other admins), which no sub-admin should ever
// be able to reach regardless of what permissions they were granted.
const requireSuperAdmin = (req, res, next) => {
  if (req.admin?.role !== 'superadmin') {
    return res.status(403).json({ message: 'Superadmin access required.' });
  }
  next();
};

// Blocks a sub-admin from a section they weren't granted, even if they
// somehow call the API directly (not just hidden from the sidebar UI).
// Superadmins always pass, permissions is embedded in their JWT at login.
const requirePermission = (section) => (req, res, next) => {
  if (req.admin?.role === 'superadmin') return next();
  const perms = Array.isArray(req.admin?.permissions) ? req.admin.permissions : [];
  if (!perms.includes(section)) {
    return res.status(403).json({ message: `You don't have access to the "${section}" section. Ask your superadmin to grant it.` });
  }
  next();
};

module.exports = { adminProtect, requireSuperAdmin, requirePermission };
