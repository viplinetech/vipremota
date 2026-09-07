const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  addApplication,
  getApplications,
  updateApplication,
  deleteApplication
} = require('../controllers/applicationController');

// All application routes require authentication
router.use(protect);

// POST   /api/applications          — save new application
router.post('/', addApplication);

// GET    /api/applications          — get all user applications
router.get('/', getApplications);

// PUT    /api/applications/:id      — update application status
router.put('/:id', updateApplication);

// DELETE /api/applications/:id      — delete application
router.delete('/:id', deleteApplication);

module.exports = router;
