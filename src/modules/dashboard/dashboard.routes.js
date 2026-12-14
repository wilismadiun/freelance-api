const express = require('express');
const { z } = require('zod');
const { authenticate } = require('../../common/middleware/auth.middleware');
const validate = require('../../common/middleware/validate.middleware');
const dashboardController = require('./dashboard.controller');

const router = express.Router();

router.use(authenticate);

const revenueQuerySchema = {
  query: z.object({
    months: z.coerce.number().int().min(1).max(24).optional(),
  }),
};

const recentLimitQuerySchema = {
  query: z.object({
    limit: z.coerce.number().int().min(1).max(20).optional(),
  }),
};

router.get('/summary', dashboardController.getSummary);
router.get('/revenue', validate(revenueQuerySchema), dashboardController.getRevenue);
router.get(
  '/recent-projects',
  validate(recentLimitQuerySchema),
  dashboardController.getRecentProjects
);
router.get(
  '/recent-invoices',
  validate(recentLimitQuerySchema),
  dashboardController.getRecentInvoices
);

module.exports = router;
