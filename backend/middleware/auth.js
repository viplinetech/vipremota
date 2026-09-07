const jwt = require('jsonwebtoken');
const supabase = require('../config/db');

const protect = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];

    if (!token) {
      return res.status(401).json({
        message: 'No token. Access denied.'
      });
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    // Confirm the user still exists and isn't suspended — a signature-valid
    // JWT for a deleted/suspended user must not keep authenticating.
    const { data: user, error } = await supabase
      .from('users')
      .select('id, is_suspended')
      .eq('id', decoded.id)
      .single();

    if (error || !user) {
      return res.status(401).json({ message: 'Account no longer exists. Please log in again.' });
    }
    if (user.is_suspended) {
      return res.status(403).json({ message: 'Account suspended.' });
    }

    req.user = decoded;
    next();

  } catch (error) {
    res.status(401).json({
      message: 'Invalid token. Access denied.'
    });
  }
};

module.exports = { protect };