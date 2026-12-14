const asyncHandler = require('../../common/utils/async-handler');
const { sendSuccess } = require('../../common/utils/response');
const invoicesService = require('./invoices.service');

const listInvoices = asyncHandler(async (req, res) => {
  const result = await invoicesService.listInvoices(req.user.id, req.query);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Invoices retrieved successfully',
    data: result.items,
    meta: result.meta,
  });
});

const getInvoiceById = asyncHandler(async (req, res) => {
  const invoice = await invoicesService.getInvoiceById(req.user.id, req.params.id);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Invoice retrieved successfully',
    data: invoice,
  });
});

const updateInvoice = asyncHandler(async (req, res) => {
  const invoice = await invoicesService.updateInvoice(req.user.id, req.params.id, req.body);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Invoice updated successfully',
    data: invoice,
  });
});

const getInvoicePdf = asyncHandler(async (req, res) => {
  const { buffer, filename } = await invoicesService.generateInvoicePdf(
    req.user.id,
    req.params.id
  );

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', buffer.length);

  return res.status(200).send(buffer);
});

module.exports = {
  listInvoices,
  getInvoiceById,
  updateInvoice,
  getInvoicePdf,
};
