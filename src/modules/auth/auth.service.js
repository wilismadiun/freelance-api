const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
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

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function parseDurationMs(duration) {
  const match = /^(\d+)([smhd])$/.exec(String(duration).trim());
  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * multipliers[unit];
}

function generateAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      type: 'access',
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN }
  );
}

async function createRefreshTokenRecord(tx, userId) {
  const rawRefreshToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashToken(rawRefreshToken);
  const expiresAt = new Date(Date.now() + parseDurationMs(env.REFRESH_TOKEN_EXPIRES_IN));

  await tx.refreshToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  return { rawRefreshToken, expiresAt };
}

async function register({ name, email, password }) {
  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existingUser) {
    throw AppError.conflict('An account with this email already exists', ERROR_CODES.EMAIL_ALREADY_EXISTS);
  }

  const hashedPassword = await bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS);

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
      },
      select: USER_SELECT,
    });

    const { rawRefreshToken, expiresAt } = await createRefreshTokenRecord(tx, user.id);
    return { user, rawRefreshToken, expiresAt };
  });

  const accessToken = generateAccessToken(result.user);

  return {
    user: result.user,
    accessToken,
    refreshToken: result.rawRefreshToken,
    refreshTokenExpiresAt: result.expiresAt,
  };
}

async function login({ email, password }) {
  const userRecord = await prisma.user.findUnique({
    where: { email },
  });

  if (!userRecord) {
    throw AppError.unauthorized('Invalid email or password', ERROR_CODES.INVALID_CREDENTIALS);
  }

  const isPasswordValid = await bcrypt.compare(password, userRecord.password);
  if (!isPasswordValid) {
    throw AppError.unauthorized('Invalid email or password', ERROR_CODES.INVALID_CREDENTIALS);
  }

  const { rawRefreshToken, expiresAt } = await createRefreshTokenRecord(prisma, userRecord.id);

  const user = {
    id: userRecord.id,
    name: userRecord.name,
    email: userRecord.email,
    createdAt: userRecord.createdAt,
    updatedAt: userRecord.updatedAt,
  };

  const accessToken = generateAccessToken(user);

  return {
    user,
    accessToken,
    refreshToken: rawRefreshToken,
    refreshTokenExpiresAt: expiresAt,
  };
}

async function refresh(rawRefreshToken) {
  if (!rawRefreshToken) {
    throw AppError.unauthorized('Refresh token is required', ERROR_CODES.TOKEN_MISSING);
  }

  const tokenHash = hashToken(rawRefreshToken);

  const existingToken = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: USER_SELECT,
      },
    },
  });

  if (!existingToken) {
    throw AppError.unauthorized('Invalid refresh token', ERROR_CODES.TOKEN_INVALID);
  }

  // Reuse detection: if a previously revoked token is presented again, revoke all active tokens
  if (existingToken.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: {
        userId: existingToken.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
    throw AppError.unauthorized(
      'Refresh token reuse detected. Please log in again.',
      ERROR_CODES.REFRESH_TOKEN_REUSED
    );
  }

  if (existingToken.expiresAt <= new Date()) {
    await prisma.refreshToken.update({
      where: { id: existingToken.id },
      data: { revokedAt: new Date() },
    });
    throw AppError.unauthorized('Refresh token has expired', ERROR_CODES.TOKEN_EXPIRED);
  }

  const rotated = await prisma.$transaction(async (tx) => {
    await tx.refreshToken.update({
      where: { id: existingToken.id },
      data: { revokedAt: new Date() },
    });

    return createRefreshTokenRecord(tx, existingToken.userId);
  });

  const accessToken = generateAccessToken(existingToken.user);

  return {
    user: existingToken.user,
    accessToken,
    refreshToken: rotated.rawRefreshToken,
    refreshTokenExpiresAt: rotated.expiresAt,
  };
}

async function logout(rawRefreshToken) {
  if (!rawRefreshToken) {
    return;
  }

  const tokenHash = hashToken(rawRefreshToken);
  await prisma.refreshToken.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

async function getMe(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: USER_SELECT,
  });

  if (!user) {
    throw AppError.notFound('User not found', ERROR_CODES.USER_NOT_FOUND);
  }

  return user;
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  getMe,
};
