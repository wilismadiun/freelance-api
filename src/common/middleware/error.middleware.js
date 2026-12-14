const { ZodError } = require('zod');
const { Prisma } = require('@prisma/client');
const env = require('../../config/env');
const logger = require('../../config/logger');
const AppError = require('../errors/app-error');
const ERROR_CODES = require('../errors/error-codes');
const { sendError } = require('../utils/response');

function normalizeError(err) {
  if (err instanceof AppError) {
    return err;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return AppError.badRequest('Validation failed', ERROR_CODES.VALIDATION_ERROR, details);
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return AppError.badRequest('Malformed JSON request body', ERROR_CODES.INVALID_INPUT);
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'field';
      return AppError.conflict(
        `A record with that ${target} already exists`,
        ERROR_CODES.CONFLICT
      );
    }
    if (err.code === 'P2003') {
      return AppError.badRequest(
        'Referenced resource does not exist or cannot be modified',
        ERROR_CODES.INVALID_INPUT
      );
    }
    if (err.code === 'P2025') {
      return AppError.notFound('Requested resource was not found', ERROR_CODES.NOT_FOUND);
    }
  }

  if (err.name === 'TokenExpiredError') {
    return AppError.unauthorized('Token has expired', ERROR_CODES.TOKEN_EXPIRED);
  }

  if (err.name === 'JsonWebTokenError') {
    return AppError.unauthorized('Invalid token', ERROR_CODES.TOKEN_INVALID);
  }

  return new AppError({
    message: 'An unexpected internal error occurred',
    statusCode: 500,
    code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    isOperational: false,
  });
}

function errorMiddleware(err, req, res, _next) {
  const normalized = normalizeError(err);

  if (normalized.statusCode >= 500 || !normalized.isOperational) {
    logger.error(err.message || 'Unhandled server error', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl,
      userId: req.user?.id,
      stack: err.stack,
    });
  } else {
    logger.warn(normalized.message, {
      code: normalized.code,
      statusCode: normalized.statusCode,
      method: req.method,
      path: req.originalUrl,
      userId: req.user?.id,
    });
  }

  const details =
    normalized.details ||
    (!env.isProduction && !normalized.isOperational ? { stack: err.stack } : null);

  return sendError(res, {
    statusCode: normalized.statusCode,
    message:
      env.isProduction && normalized.statusCode >= 500
        ? 'An unexpected internal error occurred'
        : normalized.message,
    code: normalized.code,
    details,
  });
}

module.exports = errorMiddleware;
