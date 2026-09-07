// adminManagementController.js
// Superadmin-only: create, edit, and remove other admin accounts, each with
// their own explicit list of section permissions. A sub-admin only ever
// sees (and can only ever call the API for) the sections they were granted.

const bcrypt = require('bcryptjs');
const supabase = require('../config/db');

const ALL_SECTIONS = ['overview','users','influencers','applications','withdrawals','jobs','scam-reports','knowledge-base','batch-import','subscriptions','messaging','settings','blog','marketing-content'];

// GET /api/admin/admins — list every admin account (superadmin only)
const listAdmins = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('admin_users')
      .select('id, name, email, role, permissions, is_active, last_login, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[listAdmins] supabase error:', error.message);
      return res.status(500).json({ message: 'Error fetching admins', error: error.message });
    }
    res.json({ admins: data, allSections: ALL_SECTIONS });
  } catch (err) {
    console.error('[listAdmins] error:', err.message);
    res.status(500).json({ message: 'Server error fetching admins', error: err.message });
  }
};

// POST /api/admin/admins — create a new sub-admin with selected permissions
const createAdmin = async (req, res) => {
  try {
    const { name, email, password, permissions } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email and password are required' });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters' });
    }

    const { data: existing } = await supabase.from('admin_users').select('id').eq('email', email.toLowerCase().trim()).single();
    if (existing) return res.status(400).json({ message: 'An admin with this email already exists' });

    const grantedPermissions = Array.isArray(permissions) ? permissions.filter(p => ALL_SECTIONS.includes(p)) : [];
    const hashedPassword = await bcrypt.hash(password, 10);

    const { data, error } = await supabase
      .from('admin_users')
      .insert({
        name: name.trim(),
        email: email.toLowerCase().trim(),
        password: hashedPassword,
        role: 'admin', // sub-admins only — superadmin accounts aren't created through this panel
        permissions: grantedPermissions,
        is_active: true,
      })
      .select('id, name, email, role, permissions, is_active, created_at')
      .single();

    if (error) return res.status(500).json({ message: 'Error creating admin', error: error.message });
    res.json({ message: 'Admin created successfully', admin: data });
  } catch (err) {
    console.error('[createAdmin] error:', err.message);
    res.status(500).json({ message: 'Server error creating admin' });
  }
};

// PUT /api/admin/admins/:id — update a sub-admin's permissions, name, or active status
const updateAdmin = async (req, res) => {
  try {
    const { id } = req.params;

    const { data: target } = await supabase.from('admin_users').select('id, role').eq('id', id).single();
    if (!target) return res.status(404).json({ message: 'Admin not found' });
    if (target.role === 'superadmin') {
      return res.status(403).json({ message: 'Superadmin accounts cannot be edited here' });
    }

    const { name, permissions, is_active } = req.body;
    const updates = {};
    if (name !== undefined) updates.name = name.trim();
    if (permissions !== undefined) updates.permissions = Array.isArray(permissions) ? permissions.filter(p => ALL_SECTIONS.includes(p)) : [];
    if (is_active !== undefined) updates.is_active = !!is_active;

    const { data, error } = await supabase
      .from('admin_users')
      .update(updates)
      .eq('id', id)
      .select('id, name, email, role, permissions, is_active, created_at')
      .single();

    if (error) return res.status(500).json({ message: 'Error updating admin', error: error.message });
    res.json({ message: 'Admin updated', admin: data });
  } catch (err) {
    console.error('[updateAdmin] error:', err.message);
    res.status(500).json({ message: 'Server error updating admin' });
  }
};

// PUT /api/admin/admins/:id/reset-password — superadmin sets a new password for a sub-admin
const resetAdminPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { password } = req.body;
    if (!password || password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters' });
    }

    const { data: target } = await supabase.from('admin_users').select('id, role').eq('id', id).single();
    if (!target) return res.status(404).json({ message: 'Admin not found' });
    if (target.role === 'superadmin') {
      return res.status(403).json({ message: 'Superadmin accounts cannot be edited here' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    // Stamping password_changed_at is what actually revokes that admin's
    // existing session(s) - see adminAuth.js adminProtect, which rejects
    // any token issued before this timestamp.
    const { error } = await supabase.from('admin_users').update({ password: hashedPassword, password_changed_at: new Date().toISOString() }).eq('id', id);
    if (error) return res.status(500).json({ message: 'Error resetting password', error: error.message });
    res.json({ message: 'Password reset successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Server error resetting password' });
  }
};

// PUT /api/admin/change-password — any logged-in admin (superadmin or
// sub-admin) changes their OWN password. Unlike resetAdminPassword above
// (superadmin-only, targets someone else's account, no current-password
// check needed since it's an admin override), this requires the admin to
// prove they know their current password first - the standard self-service
// pattern, same as the user-facing authController.changePassword.
const changeOwnPassword = async (req, res) => {
  try {
    const adminId = req.admin?.id;
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Both current and new password are required' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ message: 'New password must be at least 8 characters' });
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({ message: 'New password must be different from your current password' });
    }

    const { data: admin, error: findErr } = await supabase.from('admin_users').select('id, password').eq('id', adminId).single();
    if (findErr || !admin) return res.status(404).json({ message: 'Admin account not found' });

    const isMatch = await bcrypt.compare(currentPassword, admin.password);
    if (!isMatch) return res.status(400).json({ message: 'Current password is incorrect' });

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    // password_changed_at is what revokes every other already-issued token
    // for this admin (other devices/browsers, or a stolen token) - see
    // adminAuth.js adminProtect. The token that just submitted this request
    // is revoked by it too, which is why the frontend forces a re-login
    // right after this succeeds rather than continuing to use it.
    const { error: updateErr } = await supabase.from('admin_users').update({ password: hashedPassword, password_changed_at: new Date().toISOString() }).eq('id', adminId);
    if (updateErr) return res.status(500).json({ message: 'Error updating password', error: updateErr.message });

    res.json({ message: 'Password changed successfully' });
  } catch (err) {
    console.error('[changeOwnPassword] error:', err.message);
    res.status(500).json({ message: 'Server error changing password' });
  }
};

// DELETE /api/admin/admins/:id — remove a sub-admin account
const deleteAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { data: target } = await supabase.from('admin_users').select('id, role').eq('id', id).single();
    if (!target) return res.status(404).json({ message: 'Admin not found' });
    if (target.role === 'superadmin') {
      return res.status(403).json({ message: 'Superadmin accounts cannot be deleted here' });
    }

    const { error } = await supabase.from('admin_users').delete().eq('id', id);
    if (error) return res.status(500).json({ message: 'Error deleting admin', error: error.message });
    res.json({ message: 'Admin deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Server error deleting admin' });
  }
};

// PUT /api/admin/admins/bulk-action — bulk Activate / Disable / Delete for the Admins table
// Superadmin accounts are always excluded server-side, never trusted from the
// selection sent by the frontend - the same protection single-row updateAdmin/deleteAdmin enforce.
const bulkAction = async (req, res) => {
  try {
    const { ids, action } = req.body;
    if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ message: 'No admins selected' });
    if (!['activate', 'disable', 'delete'].includes(action)) return res.status(400).json({ message: 'Unknown action' });

    const { data: targets } = await supabase.from('admin_users').select('id, role').in('id', ids);
    const editableIds = (targets || []).filter(a => a.role !== 'superadmin').map(a => a.id);
    if (!editableIds.length) return res.status(400).json({ message: 'Superadmin accounts cannot be changed here' });

    if (action === 'delete') {
      const { error } = await supabase.from('admin_users').delete().in('id', editableIds);
      if (error) return res.status(500).json({ message: 'Bulk action failed', error: error.message });
      return res.json({ message: `${editableIds.length} admin${editableIds.length !== 1 ? 's' : ''} deleted` });
    }

    const { error } = await supabase.from('admin_users').update({ is_active: action === 'activate' }).in('id', editableIds);
    if (error) return res.status(500).json({ message: 'Bulk action failed', error: error.message });
    res.json({ message: `${editableIds.length} admin${editableIds.length !== 1 ? 's' : ''} ${action === 'activate' ? 'activated' : 'disabled'}` });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = { listAdmins, createAdmin, updateAdmin, resetAdminPassword, deleteAdmin, bulkAction, changeOwnPassword, ALL_SECTIONS };
