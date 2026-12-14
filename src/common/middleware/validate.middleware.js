const AppError = require('../errors/app-error');
const ERROR_CODES = require('../errors/error-codes');

/**
 * Validates request parts (`body`, `query`, `params`) against Zod schemas.
 * Accepts either `{ body, query, params }` or a direct Zod schema (treated as body).
 */
function validate(schemas) {
  return function validationMiddleware(req, _res, next) {
    const schemaMap =
      typeof schemas?.safeParse === 'function' ? { body: schemas } : schemas || {};

    const errors = [];

    for (const part of ['params', 'query', 'body']) {
      if (!schemaMap[part]) {
        continue;
      }

      const result = schemaMap[part].safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          errors.push({
            location: part,
            field: issue.path.join('.') || part,
            message: issue.message,
          });
        }
      } else {
        req[part] = result.data;
      }
    }

    if (errors.length > 0) {
      return next(
        AppError.badRequest('Request validation failed', ERROR_CODES.VALIDATION_ERROR, errors)
      );
    }

    return next();
  };
}

module.exports = validate;
