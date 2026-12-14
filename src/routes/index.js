const express = require('express');
const { prisma } = require('../config/database');
const { sendSuccess } = require('../common/utils/response');

const authRoutes = require('../modules/auth/auth.routes');
const usersRoutes = require('../modules/users/users.routes');
const clientsRoutes = require('../modules/clients/clients.routes');
const projectsRoutes = require('../modules/projects/projects.routes');
const invoicesRoutes = require('../modules/invoices/invoices.routes');
const paymentsRoutes = require('../modules/payments/payments.routes');
const dashboardRoutes = require('../modules/dashboard/dashboard.routes');

const router = express.Router();

router.get('/health', async (_req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return sendSuccess(res, {
      statusCode: 200,
      message: 'FreelanceFlow API is healthy',
      data: {
        status: 'ok',
        database: 'connected',
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/clients', clientsRoutes);
router.use('/projects', projectsRoutes);
router.use('/invoices', invoicesRoutes);
router.use('/payments', paymentsRoutes);
router.use('/dashboard', dashboardRoutes);

module.exports = router;
