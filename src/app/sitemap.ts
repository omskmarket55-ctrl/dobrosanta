import type { MetadataRoute } from 'next';
import { absoluteUrl, PUBLIC_PAGE_PATHS } from '@/lib/seo';
import { SEO_GUIDES, GUIDE_DATE } from '@/lib/seo-guides';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...PUBLIC_PAGE_PATHS.map(path => ({ url: absoluteUrl(path) })),
    ...SEO_GUIDES.map(g => ({ url: absoluteUrl(g.path), lastModified: `${GUIDE_DATE}T00:00:00+05:00` })),
  ];
}
