import { z } from 'zod';
import { HttpError } from '../middlewares/errorHandler.js';

export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Données invalides',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}

export { PAGE_KEYS as PAGES } from './siteSchema.js';

export const slugSchema = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'minuscules, chiffres et tirets uniquement');

const nullableText = (max) => z.string().trim().max(max).nullable().optional();

// URL d'image : https ou chemin local du front. Bloque javascript:, data:, etc.
const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^https:\/\/[^\s]+$/i.test(v) || /^\/(assets|media)\/[\w\-./]+$/.test(v), {
    message: 'doit commencer par https://, /assets/ ou /media/',
  })
  .refine((v) => !v.includes('..'), { message: 'chemin invalide' })
  .nullable()
  .optional();

const isoDate = z.iso.datetime({ offset: true }).nullable().optional();

export const eventCreateSchema = z.object({
  slug: slugSchema,
  title: z.string().trim().min(1).max(200),
  description: nullableText(5000),
  startsAt: isoDate,
  endsAt: isoDate,
  doorsAt: isoDate,
  venue: nullableText(300),
  address: nullableText(300),
  priceCents: z.number().int().min(0).max(100000).nullable().optional(),
  capacity: z.number().int().min(1).max(100000).nullable().optional(),
  haFormSlug: z
    .string()
    .trim()
    .max(200)
    .regex(/^[a-z0-9-]+$/, 'slug HelloAsso invalide')
    .nullable()
    .optional(),
  published: z.boolean().optional(),
});

export const eventUpdateSchema = eventCreateSchema.omit({ slug: true }).partial().strict();

export const contentBlockSchema = z.object({
  value: z.string().max(20000),
  position: z.number().int().min(0).max(1000).optional(),
});

export const contentKeySchema = z
  .string()
  .regex(/^[a-z0-9_]{1,50}$/, 'clé : minuscules, chiffres et _ (50 max)');

export const artistCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  bio: nullableText(5000),
  imageUrl,
  position: z.number().int().min(0).max(1000).optional(),
});

export const artistUpdateSchema = artistCreateSchema.partial().strict();

export const loginSchema = z.object({
  username: z.string().max(100),
  password: z.string().min(1).max(200),
});

export const idSchema = z.coerce.number().int().positive();
