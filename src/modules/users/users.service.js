const bcrypt = require('bcrypt');
const env = require('../../config/env');
const { prisma } = require('../../config/database');
const AppError = require('../../common/errors/app-error');
const ERROR_CODES = require('../../common/errors/error-codes');

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  createdAt: true,
  updatedAt: true,
};

async function getProfile(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: USER_SELECT,
  });

  if (!user) {
    throw AppError.notFound('User not found', ERROR_CODES.USER_NOT_FOUND);
  }

  return user;
}

async function updateProfile(userId, { name, email }) {
  if (email) {
    const existing = await prisma.user.findFirst({
      where: {
        email,
        id: { not: userId },
      },
      select: { id: true },
    });

    if (existing) {
      throw AppError.conflict(
        'An account with this email already exists',
        ERROR_CODES.EMAIL_ALREADY_EXISTS
      );
    }
  }

  const updateData = {};
  if (name !== undefined) {
    updateData.name = name;
  }
  if (email !== undefined) {
    updateData.email = email;
  }

  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: updateData,
    select: USER_SELECT,
  });

  return updatedUser;
}

async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      password: true,
    },
  });

  if (!user) {
    throw AppError.notFound('User not found', ERROR_CODES.USER_NOT_FOUND);
  }

  const isValid = await bcrypt.compare(currentPassword, user.password);
  if (!isValid) {
    throw AppError.unauthorized(
      'Current password is incorrect',
      ERROR_CODES.INVALID_CURRENT_PASSWORD
    );
  }

  const hashedPassword = await bcrypt.hash(newPassword, env.BCRYPT_SALT_ROUNDS);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });

    // Revoke all active refresh tokens after password change
    await tx.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  });
}

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
};
