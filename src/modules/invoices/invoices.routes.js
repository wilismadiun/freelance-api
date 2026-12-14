const express = require('express');
const { authenticate } = require('../../common/middleware/auth.middleware');
const validate = require('../../common/middleware/validate.middleware');
const invoicesController = require('./invoices.controller');
const {
  invoiceIdParamSchema,
  listInvoicesQuerySchema,
  updateInvoiceSchema,
} = require('./invoices.validation');

const router = express.Router();

router.use(authenticate);

router.get('/', validate(listInvoicesQuerySchema), invoicesController.listInvoices);
router.get('/:id', validate(invoiceIdParamSchema), invoicesController.getInvoiceById);
router.patch('/:id', validate(updateInvoiceSchema), invoicesController.updateInvoice);
router.get('/:id/pdf', validate(invoiceIdParamSchema), invoicesController.getInvoicePdf);

module.exports = router;
