const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const supabase = require('../config/db');

router.use(protect);

// Helper — resolve user UUID from email (matches auth pattern used across project)
const getUserId = async (email) => {
  const { data, error } = await supabase
    .from('users')
    .select('id')
    .eq('email', email)
    .single();
  if (error || !data) return null;
  return data.id;
};

// GET /api/notifications — get all notifications for user
router.get('/', async (req, res) => {
  try {
    const userId = await getUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) return res.status(500).json({ message: 'Error fetching notifications', error: error.message });

    const unreadCount = (data || []).filter(n => !n.is_read).length;
    res.json({ message: 'Notifications retrieved', unreadCount, notifications: data || [] });
  } catch (err) {
    console.error('[notifications GET] Error:', err.message);
    res.status(500).json({ message: 'Server error fetching notifications' });
  }
});

// PUT /api/notifications/read-all — mark all as read
// ⚠️ MUST be defined BEFORE /:id/read so Express doesn't treat "read-all" as an :id param
router.put('/read-all', async (req, res) => {
  try {
    const userId = await getUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);

    if (error) return res.status(500).json({ message: 'Error marking notifications', error: error.message });
    res.json({ message: 'All notifications marked as read' });
  } catch (err) {
    console.error('[notifications read-all] Error:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/notifications/:id/read — mark one as read
router.put('/:id/read', async (req, res) => {
  try {
    const userId = await getUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', req.params.id)
      .eq('user_id', userId);

    if (error) return res.status(500).json({ message: 'Error marking notification', error: error.message });
    res.json({ message: 'Notification marked as read' });
  } catch (err) {
    console.error('[notifications mark-read] Error:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/notifications/bulk-read — mark a specific set of notifications as
// read in one call, for the "select some, mark as read" bulk action.
router.put('/bulk-read', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ message: 'No notifications selected' });

    const userId = await getUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .in('id', ids);

    if (error) return res.status(500).json({ message: 'Error marking notifications', error: error.message });
    res.json({ message: `${ids.length} notification${ids.length !== 1 ? 's' : ''} marked as read` });
  } catch (err) {
    console.error('[notifications bulk-read] Error:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/notifications/bulk-delete — delete a specific set of
// notifications in one call. POST (not DELETE) so the id array travels as a
// normal JSON body without relying on client/proxy support for a body on a
// DELETE request.
router.post('/bulk-delete', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ message: 'No notifications selected' });

    const userId = await getUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('user_id', userId)
      .in('id', ids);

    if (error) return res.status(500).json({ message: 'Error deleting notifications', error: error.message });
    res.json({ message: `${ids.length} notification${ids.length !== 1 ? 's' : ''} deleted` });
  } catch (err) {
    console.error('[notifications bulk-delete] Error:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /api/notifications/read — clear (archive) every already-read
// notification for this user, keeping unread ones untouched.
// ⚠️ MUST be defined BEFORE /:id so Express doesn't treat "read" as an :id param
router.delete('/read', async (req, res) => {
  try {
    const userId = await getUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('user_id', userId)
      .eq('is_read', true);

    if (error) return res.status(500).json({ message: 'Error clearing notifications', error: error.message });
    res.json({ message: 'Read notifications cleared' });
  } catch (err) {
    console.error('[notifications clear-read] Error:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /api/notifications/:id — delete a single notification
router.delete('/:id', async (req, res) => {
  try {
    const userId = await getUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', userId);

    if (error) return res.status(500).json({ message: 'Error deleting notification', error: error.message });
    res.json({ message: 'Notification deleted' });
  } catch (err) {
    console.error('[notifications delete] Error:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;