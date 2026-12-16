const express = require('express');
const router = express.Router();
const authController = require('./auth.controller');
const { auth } = require('../../middleware/auth.middleware');

router.post('/signup', authController.signup);
router.post('/login', authController.login);
router.post('/forgot-password', authController.forgotPassword);
router.post('/reset-password/:token', authController.resetPassword);
router.post('/me', auth, authController.getMe);

module.exports = router;
