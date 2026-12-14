const { PrismaClient } = require('@prisma/client');
const env = require('./env');
const logger = require('./logger');

const prisma = new PrismaClient({
  log: env.isDevelopment
    ? [
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
      ]
    : [{ emit: 'event', level: 'error' }],
});

prisma.$on('error', (event) => {
  logger.error('Prisma error', { target: event.target, message: event.message });
});

if (env.isDevelopment) {
  prisma.$on('warn', (event) => {
    logger.warn('Prisma warning', { target: event.target, message: event.message });
  });
}

async function connectDatabase() {
  await prisma.$connect();
  logger.info('Connected to PostgreSQL database');
}

async function disconnectDatabase() {
  await prisma.$disconnect();
  logger.info('Disconnected from PostgreSQL database');
}

module.exports = {
  prisma,
  connectDatabase,
  disconnectDatabase,
};
