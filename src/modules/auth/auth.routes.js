const express = require('express');
const rateLimit = require('express-rate-limit');
const env = require('../../config/env');
const ERROR_CODES = require('../../common/errors/error-codes');
const { authenticate, verifyCookieOrigin } = require('../../common/middleware/auth.middleware');
const validate = require('../../common/middleware/validate.middleware');
const authController = require('./auth.controller');
const { registerSchema, loginSchema } = require('./auth.validation');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts, please try again later',
    error: {
      code: ERROR_CODES.RATE_LIMIT_EXCEEDED,
    },
  },
});

router.post('/register', authLimiter, validate(registerSchema), authController.register);
router.post('/login', authLimiter, validate(loginSchema), authController.login);
router.post('/refresh', authLimiter, verifyCookieOrigin, authController.refresh);
router.post('/logout', verifyCookieOrigin, authController.logout);
router.get('/me', authenticate, authController.getMe);

module.exports = router;
