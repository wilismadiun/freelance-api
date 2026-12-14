const ERROR_CODES = require('./error-codes');

class AppError extends Error {
  constructor({
    message,
    statusCode = 500,
    code = ERROR_CODES.INTERNAL_SERVER_ERROR,
    details = null,
    isOperational = true,
  }) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message, code = ERROR_CODES.INVALID_INPUT, details = null) {
    return new AppError({ message, statusCode: 400, code, details });
  }

  static unauthorized(message = 'Authentication required', code = ERROR_CODES.UNAUTHORIZED) {
    return new AppError({ message, statusCode: 401, code });
  }

  static forbidden(message = 'Access denied', code = ERROR_CODES.FORBIDDEN) {
    return new AppError({ message, statusCode: 403, code });
  }

  static notFound(message = 'Resource not found', code = ERROR_CODES.NOT_FOUND) {
    return new AppError({ message, statusCode: 404, code });
  }

  static conflict(message, code = ERROR_CODES.CONFLICT) {
    return new AppError({ message, statusCode: 409, code });
  }

  static unprocessable(message, code = ERROR_CODES.VALIDATION_ERROR, details = null) {
    return new AppError({ message, statusCode: 422, code, details });
  }
}

module.exports = AppError;
