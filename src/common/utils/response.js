function sendSuccess(res, { statusCode = 200, message = 'Success', data = null, meta = null }) {
  const payload = {
    success: true,
    message,
  };

  if (data !== undefined && data !== null) {
    payload.data = data;
  }

  if (meta !== undefined && meta !== null) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}

function sendError(res, { statusCode = 500, message = 'Internal server error', code, details = null }) {
  const error = { code };
  if (details !== undefined && details !== null) {
    error.details = details;
  }

  return res.status(statusCode).json({
    success: false,
    message,
    error,
  });
}

module.exports = {
  sendSuccess,
  sendError,
};
