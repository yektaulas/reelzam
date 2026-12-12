import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    draft: z.boolean().default(false),
    /** Yazının sonunda gösterilen araç yönlendirmesi. */
    cta: z
      .object({
        title: z.string(),
        text: z.string(),
        label: z.string(),
        href: z.string(),
      })
      .optional(),
  }),
});

export const collections = { blog };
