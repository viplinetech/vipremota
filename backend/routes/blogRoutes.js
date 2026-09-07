// blogRoutes.js — public, read-only. Admin CRUD lives in adminRoutes.js
// alongside every other admin-managed content type, gated by requirePermission.
const express = require('express');
const router = express.Router();
const { listPublicPosts, getPublicPost, getCoverImage, incrementView, toggleLike } = require('../controllers/blogController');

router.get('/', listPublicPosts);
router.get('/:slug/cover.png', getCoverImage);
router.post('/:slug/view', incrementView);
router.post('/:slug/like', toggleLike);
router.get('/:slug', getPublicPost);

module.exports = router;
