const http = require('http');
const env = require('./config/env');
const logger = require('./config/logger');
const { connectDatabase, disconnectDatabase } = require('./config/database');
const app = require('./app');

let server;

async function startServer() {
  try {
    await connectDatabase();

    server = http.createServer(app);

    server.listen(env.PORT, () => {
      logger.info(`FreelanceFlow API server running`, {
        port: env.PORT,
        environment: env.NODE_ENV,
      });
    });
  } catch (err) {
    logger.error('Failed to start FreelanceFlow API server', { error: err.message, stack: err.stack });
    await disconnectDatabase();
    process.exit(1);
  }
}

async function shutdown(signal) {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  if (server) {
    server.close(async (err) => {
      if (err) {
        logger.error('Error closing HTTP server', { error: err.message });
      }
      await disconnectDatabase();
      process.exit(err ? 1 : 0);
    });

    // Force exit if shutdown hangs
    setTimeout(async () => {
      logger.error('Graceful shutdown timed out; forcing exit');
      await disconnectDatabase();
      process.exit(1);
    }, 10000).unref();
  } else {
    await disconnectDatabase();
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Promise Rejection', {
    reason: reason instanceof Error ? reason.message : reason,
    stack: reason instanceof Error ? reason.stack : undefined,
  });
  shutdown('unhandledRejection');
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception', { error: err.message, stack: err.stack });
  shutdown('uncaughtException');
});

startServer();
