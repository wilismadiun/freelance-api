const AppError = require('../errors/app-error');
const ERROR_CODES = require('../errors/error-codes');

function notFoundMiddleware(req, _res, next) {
  next(
    AppError.notFound(
      `Route ${req.method} ${req.originalUrl} not found`,
      ERROR_CODES.NOT_FOUND
    )
  );
}

module.exports = notFoundMiddleware;
