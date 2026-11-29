import { defineConfig } from 'astro/config'
import mdx from '@astrojs/mdx'

const site = process.env.SITE_URL || process.env.CF_PAGES_URL || undefined

export default defineConfig({
  ...(site ? { site } : {}),
  integrations: [mdx()],
  output: 'static',
  compressHTML: true,
  markdown: {
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark' },
    },
  },
})
