const asyncHandler = require('../../common/utils/async-handler');
const { sendSuccess } = require('../../common/utils/response');
const paymentsService = require('./payments.service');

const listPayments = asyncHandler(async (req, res) => {
  const result = await paymentsService.listPayments(req.user.id, req.query);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Payments retrieved successfully',
    data: result.items,
    meta: result.meta,
  });
});

const getPaymentById = asyncHandler(async (req, res) => {
  const payment = await paymentsService.getPaymentById(req.user.id, req.params.id);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Payment retrieved successfully',
    data: payment,
  });
});

const createPayment = asyncHandler(async (req, res) => {
  const result = await paymentsService.createPayment(req.user.id, req.body);

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Payment recorded successfully',
    data: result,
  });
});

const updatePayment = asyncHandler(async (req, res) => {
  const result = await paymentsService.updatePayment(req.user.id, req.params.id, req.body);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Payment updated successfully',
    data: result,
  });
});

module.exports = {
  listPayments,
  getPaymentById,
  createPayment,
  updatePayment,
};
