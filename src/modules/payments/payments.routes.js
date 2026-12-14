const express = require('express');
const { authenticate } = require('../../common/middleware/auth.middleware');
const validate = require('../../common/middleware/validate.middleware');
const paymentsController = require('./payments.controller');
const {
  paymentIdParamSchema,
  listPaymentsQuerySchema,
  createPaymentSchema,
  updatePaymentSchema,
} = require('./payments.validation');

const router = express.Router();

router.use(authenticate);

router.get('/', validate(listPaymentsQuerySchema), paymentsController.listPayments);
router.get('/:id', validate(paymentIdParamSchema), paymentsController.getPaymentById);
router.post('/', validate(createPaymentSchema), paymentsController.createPayment);
router.patch('/:id', validate(updatePaymentSchema), paymentsController.updatePayment);

module.exports = router;
