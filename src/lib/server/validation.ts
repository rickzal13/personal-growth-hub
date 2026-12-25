import { z } from 'zod';

export const registerSchema = z.object({
  email: z
    .email('Please enter a valid email address.')
    .transform((v) => v.trim().toLowerCase()),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9_.-]{3,32}$/,
      'Username must be 3-32 characters (letters, numbers, _, ., -).'
    ),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
});

export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Username is required.')
    .max(64),
  password: z.string().min(1, 'Password is required.').max(128),
  turnstileToken: z.string().max(4096).optional(),
});

export const learningCategorySchema = z.enum([
  'dsa',
  'system_design',
  'code_review',
  'english_vocab',
  'english_interview',
]);

export const difficultySchema = z.enum(['easy', 'medium', 'hard']);
export const srsRatingSchema = z.enum([
  'forgot',
  'hard',
  'good',
  'easy',
  'requeue',
  'mastered',
]);
export const studyActionSchema = z.enum(['requeue', 'next', 'reset']);
export const noteSourceTypeSchema = z.enum([
  'book',
  'article',
  'interview_feedback',
  'general',
]);

export const createLearningItemSchema = z
  .object({
    category: learningCategorySchema,
    difficulty: difficultySchema.nullable().optional(),
    title: z.string().trim().max(180).nullable().optional(),
    prompt: z.string().trim().min(1, 'Prompt is required.').max(8000),
    options: z.array(z.string().trim().min(1).max(600)).length(4).nullable().optional(),
    correct_option_index: z.number().int().min(0).max(3).nullable().optional(),
    answer: z.string().trim().min(1, 'Answer is required.').max(12000),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
  })
  .refine(
    (data) => {
      const hasOptions = Array.isArray(data.options);
      const hasIndex =
        data.correct_option_index !== null &&
        data.correct_option_index !== undefined;
      return hasOptions === hasIndex;
    },
    {
      message:
        'Multiple-choice questions require both 4 options and correct_option_index (0-3).',
    }
  );

export const submitSrsReviewSchema = z.object({
  itemId: z.uuid('Invalid item ID.'),
  action: studyActionSchema,
  countInDailyLog: z.boolean().optional().default(true),
});

export const submitQuizSchema = z.object({
  itemId: z.uuid('Invalid item ID.'),
  selectedIndex: z.number().int().min(0).max(3),
});

export const createNoteSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(200),
  source_type: noteSourceTypeSchema.optional().default('general'),
  author_or_ref: z.string().trim().max(200).nullable().optional(),
  summary_md: z.string().trim().min(1, 'Summary content is required.').max(30000),
  action_items: z.array(z.string().trim().min(1).max(400)).max(20).optional().default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
});

export const patchNoteSchema = z
  .object({
    id: z.uuid('Invalid note ID.'),
    is_read: z.boolean().optional(),
    action_items: z.array(z.string().trim().min(1).max(400)).max(20).optional(),
  })
  .refine((d) => d.is_read !== undefined || d.action_items !== undefined, {
    message: 'Provide at least one field to update.',
  });

export function formatZodError(error: z.ZodError): string {
  const firstIssue = error.issues[0];
  return firstIssue?.message ?? 'Invalid input.';
}
