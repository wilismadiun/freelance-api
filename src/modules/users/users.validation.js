const { z } = require('zod');
const { passwordSchema } = require('../auth/auth.validation');

const updateProfileSchema = {
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(2, 'Name must be at least 2 characters long')
        .max(120, 'Name must not exceed 120 characters')
        .optional(),
      email: z
        .string()
        .trim()
        .toLowerCase()
        .email('Please provide a valid email address')
        .max(255, 'Email must not exceed 255 characters')
        .optional(),
    })
    .refine((data) => data.name !== undefined || data.email !== undefined, {
      message: 'At least one field (name or email) must be provided',
    }),
};

const changePasswordSchema = {
  body: z
    .object({
      currentPassword: z.string().min(1, 'Current password is required'),
      newPassword: passwordSchema,
    })
    .refine((data) => data.currentPassword !== data.newPassword, {
      message: 'New password must be different from the current password',
      path: ['newPassword'],
    }),
};

module.exports = {
  updateProfileSchema,
  changePasswordSchema,
};
