import { z } from 'zod';
import { normalizeAddress } from './crypto.rules.js';

/** Báo giá: địa chỉ ví MetaMask của khách (chuẩn hóa checksum EIP-55) */
export const cryptoQuoteSchema = z.object({
  payer: z
    .string({ message: 'Invalid wallet address' })
    .trim()
    .transform((v, ctx) => {
      const address = normalizeAddress(v);
      if (!address) {
        ctx.addIssue({ code: 'custom', message: 'Invalid wallet address' });
        return z.NEVER;
      }
      return address;
    }),
});
