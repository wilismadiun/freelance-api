const env = require('../../config/env');
const asyncHandler = require('../../common/utils/async-handler');
const { sendSuccess } = require('../../common/utils/response');
const authService = require('./auth.service');

const REFRESH_COOKIE_NAME = 'ff_refresh_token';

function getRefreshCookieOptions(expiresAt) {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    signed: true,
    path: '/api/v1/auth',
    expires: expiresAt,
  };
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    signed: true,
    path: '/api/v1/auth',
  });
}

const register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.body);

  res.cookie(
    REFRESH_COOKIE_NAME,
    result.refreshToken,
    getRefreshCookieOptions(result.refreshTokenExpiresAt)
  );

  return sendSuccess(res, {
    statusCode: 201,
    message: 'User registered successfully',
    data: {
      user: result.user,
      accessToken: result.accessToken,
    },
  });
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body);

  res.cookie(
    REFRESH_COOKIE_NAME,
    result.refreshToken,
    getRefreshCookieOptions(result.refreshTokenExpiresAt)
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Login successful',
    data: {
      user: result.user,
      accessToken: result.accessToken,
    },
  });
});

const refresh = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.signedCookies?.[REFRESH_COOKIE_NAME];

  try {
    const result = await authService.refresh(rawRefreshToken);

    res.cookie(
      REFRESH_COOKIE_NAME,
      result.refreshToken,
      getRefreshCookieOptions(result.refreshTokenExpiresAt)
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Access token refreshed successfully',
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
    });
  } catch (err) {
    clearRefreshCookie(res);
    throw err;
  }
});

const logout = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.signedCookies?.[REFRESH_COOKIE_NAME];
  await authService.logout(rawRefreshToken);
  clearRefreshCookie(res);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Logged out successfully',
  });
});

const getMe = asyncHandler(async (req, res) => {
  const user = await authService.getMe(req.user.id);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Authenticated user retrieved successfully',
    data: user,
  });
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  getMe,
};
