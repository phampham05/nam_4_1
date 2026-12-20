import { z } from 'zod';

const text = (label, max) => z.string({ message: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} is too long`);

export const contactSchema = z.object({
  fullName: text('Full name', 100),
  email: z.email({ message: 'Email is invalid' }).max(150),
  phone: z.string().trim().regex(/^(0|\+84)\d{9}$/, 'Phone is invalid'),
  content: text('Content', 2000),
  website: z.string().max(200).optional(),
});
