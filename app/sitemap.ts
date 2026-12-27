import { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

// Update lastModified when the page content actually changes; a date that
// changes on every build teaches Google to ignore it.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      lastModified: '2026-10-17',
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${SITE_URL}/legal`,
      lastModified: '2026-12-27',
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ]
}
