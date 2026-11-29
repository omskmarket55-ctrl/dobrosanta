import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.APP_URL ?? 'https://dobrosanta.ru';
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/how-it-works', '/rules', '/corporate', '/charity', '/charity/reports', '/legal/'],
        disallow: ['/account', '/org', '/admin', '/join', '/payments', '/api/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
