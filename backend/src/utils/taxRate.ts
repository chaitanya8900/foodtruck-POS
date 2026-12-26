import { z } from 'zod';

// Accept numeric form values from both settings APIs without coercing blanks to zero.
export const taxRateSchema = z.union([
  z.number(),
  z.string().trim().regex(/^(?:\d+\.?\d*|\.\d+)$/).transform(Number),
]).pipe(z.number().min(0).max(100, 'Tax rate must be between 0 and 100%.'));
