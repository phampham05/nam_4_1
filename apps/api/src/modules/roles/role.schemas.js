import { z } from 'zod';

const description = z.string().trim().max(255).nullish();

export const roleSchema = z.object({
  name: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z_]{2,50}$/, 'Role name must contain 2-50 letters or underscores'),
  description,
  permissions: z.array(z.string().trim().toUpperCase().min(1).max(100)).max(50).optional(),
});

export const permissionSchema = z.object({
  name: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z_]{2,100}$/, 'Permission name must contain 2-100 letters or underscores'),
  description,
});
