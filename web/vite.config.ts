import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Link previews need full addresses. Vercel gives the site's address to every build.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL
const site = host ? `https://${host}/` : './'

export default defineConfig({
  base: './', // relative paths, so the built site works from any folder
  plugins: [react(), { name: 'site-address', transformIndexHtml: html => html.replaceAll('%SITE%', site) }],
})
