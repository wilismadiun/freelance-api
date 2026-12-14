const asyncHandler = require('../../common/utils/async-handler');
const { sendSuccess } = require('../../common/utils/response');
const dashboardService = require('./dashboard.service');

const getSummary = asyncHandler(async (req, res) => {
  const summary = await dashboardService.getSummary(req.user.id);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Dashboard summary retrieved successfully',
    data: summary,
  });
});

const getRevenue = asyncHandler(async (req, res) => {
  const revenue = await dashboardService.getRevenue(req.user.id, req.query);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Dashboard revenue retrieved successfully',
    data: revenue,
  });
});

const getRecentProjects = asyncHandler(async (req, res) => {
  const projects = await dashboardService.getRecentProjects(req.user.id, req.query);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Recent projects retrieved successfully',
    data: projects,
  });
});

const getRecentInvoices = asyncHandler(async (req, res) => {
  const invoices = await dashboardService.getRecentInvoices(req.user.id, req.query);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Recent invoices retrieved successfully',
    data: invoices,
  });
});

module.exports = {
  getSummary,
  getRevenue,
  getRecentProjects,
  getRecentInvoices,
};
