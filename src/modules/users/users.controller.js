const asyncHandler = require('../../common/utils/async-handler');
const { sendSuccess } = require('../../common/utils/response');
const usersService = require('./users.service');

const getMe = asyncHandler(async (req, res) => {
  const user = await usersService.getProfile(req.user.id);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'User profile retrieved successfully',
    data: user,
  });
});

const updateMe = asyncHandler(async (req, res) => {
  const user = await usersService.updateProfile(req.user.id, req.body);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'User profile updated successfully',
    data: user,
  });
});

const changePassword = asyncHandler(async (req, res) => {
  await usersService.changePassword(req.user.id, req.body);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Password updated successfully. Please log in again on other sessions.',
  });
});

module.exports = {
  getMe,
  updateMe,
  changePassword,
};
