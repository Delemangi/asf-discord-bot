import { z } from 'zod';

export const asfResponseSchema = z.object({
  Message: z.string().nullish(),
  Result: z.string().nullish(),
  Success: z.boolean(),
});

export type AsfResponse = z.infer<typeof asfResponseSchema>;
