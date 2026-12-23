import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';

export default defineConfig({
  site: 'https://soulboy1947.github.io',
  base: '/DEVINBUILT',
  integrations: [mdx()],
});
