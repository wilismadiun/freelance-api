const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const { prisma } = require('../../config/database');
const AppError = require('../errors/app-error');
const ERROR_CODES = require('../errors/error-codes');
const asyncHandler = require('../utils/async-handler');

/**
 * Verifies the Bearer JWT access token and attaches the authenticated user to `req.user`.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw AppError.unauthorized('Authorization token is required', ERROR_CODES.TOKEN_MISSING);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw AppError.unauthorized('Authorization token is required', ERROR_CODES.TOKEN_MISSING);
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw AppError.unauthorized('Access token has expired', ERROR_CODES.TOKEN_EXPIRED);
    }
    throw AppError.unauthorized('Invalid access token', ERROR_CODES.TOKEN_INVALID);
  }

  if (!payload || payload.type !== 'access' || !payload.sub) {
    throw AppError.unauthorized('Invalid access token payload', ERROR_CODES.TOKEN_INVALID);
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!user) {
    throw AppError.unauthorized('Authenticated user no longer exists', ERROR_CODES.UNAUTHORIZED);
  }

  req.user = user;
  next();
});

/**
 * Extracts normalized origin (scheme + host + port) from Origin or Referer header.
 */
function extractRequestOrigin(req) {
  const originHeader = req.get('origin');
  if (originHeader) {
    return originHeader.replace(/\/+$/, '');
  }

  const refererHeader = req.get('referer');
  if (refererHeader) {
    try {
      const parsed = new URL(refererHeader);
      return `${parsed.protocol}//${parsed.host}`;
    } catch (_err) {
      return null;
    }
  }

  return null;
}

/**
 * CSRF protection for cookie-authenticated endpoints (/auth/refresh, /auth/logout).
 * Validates Origin/Referer against configured FRONTEND_URL allowed origins.
 */
function verifyCookieOrigin(req, _res, next) {
  const requestOrigin = extractRequestOrigin(req);

  if (!requestOrigin) {
    if (env.isProduction) {
      return next(
        AppError.forbidden(
          'Missing Origin or Referer header for cookie-authenticated request',
          ERROR_CODES.CSRF_ORIGIN_INVALID
        )
      );
    }
    // Allow non-browser CLI clients (e.g. curl/Postman) in local development
    return next();
  }

  if (!env.allowedOrigins.includes(requestOrigin)) {
    return next(
      AppError.forbidden(
        'Request origin is not permitted for cookie-authenticated endpoint',
        ERROR_CODES.CSRF_ORIGIN_INVALID
      )
    );
  }

  return next();
}

module.exports = {
  authenticate,
  verifyCookieOrigin,
};
