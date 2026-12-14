const { z } = require('zod');

const uuidParam = z.object({
  id: z.string().uuid('Invalid client ID format'),
});

const optionalNullableString = (max, message) =>
  z.string().trim().max(max, message).optional().nullable();

const createClientSchema = {
  body: z.object({
    name: z
      .string()
      .trim()
      .min(2, 'Client name must be at least 2 characters long')
      .max(120, 'Client name must not exceed 120 characters'),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Please provide a valid email address')
      .max(255)
      .optional()
      .nullable(),
    phone: optionalNullableString(50, 'Phone must not exceed 50 characters'),
    company: optionalNullableString(150, 'Company must not exceed 150 characters'),
    address: optionalNullableString(1000, 'Address must not exceed 1000 characters'),
    notes: optionalNullableString(2000, 'Notes must not exceed 2000 characters'),
  }),
};

const updateClientSchema = {
  params: uuidParam,
  body: createClientSchema.body
    .partial()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update the client',
    }),
};

const clientIdParamSchema = {
  params: uuidParam,
};

const listClientsQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().trim().max(120).optional(),
    sortBy: z.enum(['name', 'company', 'createdAt', 'updatedAt']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  }),
};

module.exports = {
  createClientSchema,
  updateClientSchema,
  clientIdParamSchema,
  listClientsQuerySchema,
};
