const { z } = require('zod');

const PAYMENT_STATUSES = ['PENDING', 'COMPLETED', 'FAILED'];
const PAYMENT_METHODS = ['BANK_TRANSFER', 'CREDIT_CARD', 'E_WALLET', 'CASH', 'OTHER'];

const paymentIdParamSchema = {
  params: z.object({
    id: z.string().uuid('Invalid payment ID format'),
  }),
};

const listPaymentsQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    status: z.enum(PAYMENT_STATUSES).optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    invoiceId: z.string().uuid('Invalid invoice ID format').optional(),
    installmentId: z.string().uuid('Invalid installment ID format').optional(),
    sortBy: z.enum(['paymentDate', 'amount', 'status', 'createdAt', 'updatedAt']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  }),
};

const createPaymentSchema = {
  body: z.object({
    installmentId: z.string().uuid('Invalid installment ID format'),
    amount: z.coerce
      .number()
      .positive('Payment amount must be greater than 0')
      .max(999999999999, 'Payment amount exceeds maximum allowed value'),
    paymentDate: z.coerce.date().optional(),
    method: z.enum(PAYMENT_METHODS).default('BANK_TRANSFER'),
    reference: z.string().trim().max(150).optional().nullable(),
    status: z.enum(PAYMENT_STATUSES).default('COMPLETED'),
    notes: z.string().trim().max(2000).optional().nullable(),
  }),
};

const updatePaymentSchema = {
  params: paymentIdParamSchema.params,
  body: z
    .object({
      amount: z.coerce
        .number()
        .positive('Payment amount must be greater than 0')
        .max(999999999999, 'Payment amount exceeds maximum allowed value')
        .optional(),
      paymentDate: z.coerce.date().optional(),
      method: z.enum(PAYMENT_METHODS).optional(),
      reference: z.string().trim().max(150).optional().nullable(),
      status: z.enum(PAYMENT_STATUSES).optional(),
      notes: z.string().trim().max(2000).optional().nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update the payment',
    }),
};

module.exports = {
  PAYMENT_STATUSES,
  PAYMENT_METHODS,
  paymentIdParamSchema,
  listPaymentsQuerySchema,
  createPaymentSchema,
  updatePaymentSchema,
};
