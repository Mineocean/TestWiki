import type { APIRoute } from 'astro'
import { getCollection } from 'astro:content'
import { siteConfig } from '../site.config'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export const GET: APIRoute = async ({ site, url }) => {
  const docs = await getCollection('docs', ({ data }) => !data.protected)
  const origin = (site?.toString() || siteConfig.siteUrl || url.origin).replace(/\/$/, '')
  const routes = ['/', ...docs.map((doc) => `/docs/${doc.id}`).sort()]
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...routes.map((route) => `  <url><loc>${escapeXml(origin + route)}</loc></url>`),
    '</urlset>',
  ].join('\n')

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  })
}
