import { z } from 'zod';

export const TERM_SEASONS = [
    "Winter",
    "Spring",
    "Summer",
    "Fall",
    "First Makeup",
    "Second Makeup",
] as const;
export type TermSeason = (typeof TERM_SEASONS)[number];

export const TermSchema = z.object({
  name: z.string().trim().min(1, 'Term name is required.').regex(/^(Winter|Spring|Summer|Fall|First Makeup|Second Makeup) 20\d{2}$/,
    'The term name must be a season followed by a year, for example Winter 2026.'
  ),
  academicYear: z.string().trim().regex(/^\d{4}\/\d{4}$/, 'Academic year must be in the format YYYY/YYYY (e.g., 2025/2026)'),
  season: z.enum(TERM_SEASONS, {
    message: `Season must be one of: ${TERM_SEASONS.join(', ')}`,
  }),
  termStart: z.coerce.date(),
  termEnd: z.coerce.date(),
  teachingStart: z.coerce.date(),
  teachingEnd: z.coerce.date(),
  advisingDeadline: z.coerce.date(),
  swapDeadline: z.coerce.date(),
  isActive: z.boolean().default(false),
}).superRefine((t, ctx) => {
  const err = (path: string, message: string) =>
    ctx.addIssue({ code: 'custom', path: [path], message });

  if (t.termStart >= t.termEnd)
    err('termEnd', 'The term end date must be after the start date.');
  if (t.teachingStart >= t.teachingEnd)
    err('teachingEnd', 'The teaching end date must be after the teaching start date.');
  if (t.teachingStart < t.termStart || t.teachingEnd > t.termEnd)
    err('teachingStart', 'The teaching period must fall within the term dates.');
  if (t.advisingDeadline > t.termEnd)
    err('advisingDeadline', 'The advising deadline cannot be after the term ends.');
  if (t.swapDeadline > t.termEnd)
    err('swapDeadline', 'The swap deadline cannot be after the term ends.');
});

export type Term = z.infer<typeof TermSchema>;
