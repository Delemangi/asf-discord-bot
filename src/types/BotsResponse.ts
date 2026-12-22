import { z } from 'zod';

export const botsResponseSchema = z.object({
  Result: z.record(z.string(), z.unknown()),
});
