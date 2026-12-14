const { z } = require('zod');

const PROJECT_STATUSES = ['PLANNED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'];

const projectIdParam = z.object({
  id: z.string().uuid('Invalid project ID format'),
});

const invoiceItemSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, 'Item description is required')
    .max(255, 'Item description must not exceed 255 characters'),
  quantity: z.coerce
    .number()
    .positive('Quantity must be greater than 0')
    .max(1000000, 'Quantity is too large'),
  unitPrice: z.coerce
    .number()
    .min(0, 'Unit price cannot be negative')
    .max(999999999999, 'Unit price exceeds maximum allowed value'),
});

const installmentInputSchema = z.object({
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

const createProjectSchema = {
  body: z
    .object({
      clientId: z.string().uuid('Invalid client ID format'),
      name: z
        .string()
        .trim()
        .min(2, 'Project name must be at least 2 characters long')
        .max(150, 'Project name must not exceed 150 characters'),
      description: z.string().trim().max(5000).optional().nullable(),
      status: z.enum(PROJECT_STATUSES).default('PLANNED'),
      startDate: z.coerce.date().optional().nullable(),
      deadline: z.coerce.date().optional().nullable(),
      invoice: z.object({
        issueDate: z.coerce.date().optional(),
        dueDate: z.coerce.date({ required_error: 'Invoice dueDate is required' }),
        tax: z.coerce.number().min(0, 'Tax cannot be negative').default(0),
        discount: z.coerce.number().min(0, 'Discount cannot be negative').default(0),
        notes: z.string().trim().max(2000).optional().nullable(),
        items: z
          .array(invoiceItemSchema)
          .min(1, 'At least one invoice item is required')
          .max(100, 'Too many invoice items'),
        installments: z
          .array(installmentInputSchema)
          .min(1, 'At least one installment is required when specifying installments')
          .max(50, 'Too many payment installments')
          .optional(),
      }),
    })
    .refine(
      (data) => {
        if (data.startDate && data.deadline) {
          return data.deadline >= data.startDate;
        }
        return true;
      },
      {
        message: 'Project deadline cannot be earlier than startDate',
        path: ['deadline'],
      }
    ),
};

const updateProjectSchema = {
  params: projectIdParam,
  body: z
    .object({
      clientId: z.string().uuid('Invalid client ID format').optional(),
      name: z
        .string()
        .trim()
        .min(2, 'Project name must be at least 2 characters long')
        .max(150, 'Project name must not exceed 150 characters')
        .optional(),
      description: z.string().trim().max(5000).optional().nullable(),
      startDate: z.coerce.date().optional().nullable(),
      deadline: z.coerce.date().optional().nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update the project',
    })
    .refine(
      (data) => {
        if (data.startDate && data.deadline) {
          return data.deadline >= data.startDate;
        }
        return true;
      },
      {
        message: 'Project deadline cannot be earlier than startDate',
        path: ['deadline'],
      }
    ),
};

const updateProjectStatusSchema = {
  params: projectIdParam,
  body: z.object({
    status: z.enum(PROJECT_STATUSES),
  }),
};

const projectIdParamSchema = {
  params: projectIdParam,
};

const listProjectsQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    clientId: z.string().uuid('Invalid client ID format').optional(),
    search: z.string().trim().max(150).optional(),
    sortBy: z.enum(['name', 'status', 'startDate', 'deadline', 'createdAt', 'updatedAt']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  }),
};

module.exports = {
  PROJECT_STATUSES,
  invoiceItemSchema,
  installmentInputSchema,
  createProjectSchema,
  updateProjectSchema,
  updateProjectStatusSchema,
  projectIdParamSchema,
  listProjectsQuerySchema,
};
