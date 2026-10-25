import { z } from 'zod';

export const listUsersQuerySchema = z.object({
  role: z.string().max(50).optional(),
  status: z.enum(['active', 'suspended', 'pending_verification']).optional(),
  search: z.string().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createUserSchema = z.object({
  email: z.string().email().max(190),
  phone: z
    .string()
    .regex(/^\+?[0-9]{8,15}$/)
    .optional(),
  firstName: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100),
  password: z
    .string()
    .min(10)
    .max(128)
    .regex(/[A-Z]/)
    .regex(/[0-9]/),
  roles: z.array(z.string().max(50)).min(1).max(10),
});

export const assignRolesSchema = z.object({
  roles: z.array(z.string().max(50)).min(1).max(10),
});

export const updateStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
  reason: z.string().trim().min(3).max(500).optional(),
});
