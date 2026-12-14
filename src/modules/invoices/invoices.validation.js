const { z } = require('zod');
const { invoiceItemSchema } = require('../projects/projects.validation');

const INVOICE_STATUSES = ['UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERDUE'];

const invoiceIdParamSchema = {
  params: z.object({
    id: z.string().uuid('Invalid invoice ID format'),
  }),
};

const listInvoicesQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    status: z.enum(INVOICE_STATUSES).optional(),
    clientId: z.string().uuid('Invalid client ID format').optional(),
    projectId: z.string().uuid('Invalid project ID format').optional(),
    search: z.string().trim().max(150).optional(),
    sortBy: z
      .enum(['invoiceNumber', 'issueDate', 'dueDate', 'total', 'status', 'createdAt', 'updatedAt'])
      .optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  }),
};

const updateInstallmentSchema = z.object({
  id: z.string().uuid('Invalid installment ID format').optional(),
  name: z
    .string()
    .trim()
    .min(1, 'Installment name is required')
    .max(120, 'Installment name must not exceed 120 characters'),
  amount: z.coerce
    .number()
    .positive('Installment amount must be greater than 0')
    .max(999999999999, 'Installment amount exceeds maximum allowed value'),
  dueDate: z.coerce.date({ invalid_type_error: 'Invalid installment due date' }),
});

const updateInvoiceSchema = {
  params: invoiceIdParamSchema.params,
  body: z
    .object({
      issueDate: z.coerce.date().optional(),
      dueDate: z.coerce.date().optional(),
      tax: z.coerce.number().min(0, 'Tax cannot be negative').optional(),
      discount: z.coerce.number().min(0, 'Discount cannot be negative').optional(),
      notes: z.string().trim().max(2000).optional().nullable(),
      items: z
        .array(invoiceItemSchema)
        .min(1, 'At least one invoice item is required')
        .max(100, 'Too many invoice items')
        .optional(),
      installments: z
        .array(updateInstallmentSchema)
        .min(1, 'At least one payment installment is required')
        .max(50, 'Too many payment installments')
        .optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update the invoice',
    }),
};

module.exports = {
  INVOICE_STATUSES,
  invoiceIdParamSchema,
  listInvoicesQuerySchema,
  updateInvoiceSchema,
};
