import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/account', '/org/', '/admin', '/join/', '/documents/', '/payments/', '/corporate/new'] }],
    sitemap: absoluteUrl('/sitemap.xml'),
    host: 'dobrosanta.ru',
  };
}
