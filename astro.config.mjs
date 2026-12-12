// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://reelzam.com.tr',
  trailingSlash: 'always',
  integrations: [sitemap()],
});
