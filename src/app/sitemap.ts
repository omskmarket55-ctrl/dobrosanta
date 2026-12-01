import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.APP_URL ?? 'https://dobrosanta.ru';
  const now = new Date();
  const publicRoutes = [
    '',
    '/how-it-works',
    '/rules',
    '/corporate',
    '/charity',
    '/charity/reports',
    '/support',
    '/legal/privacy',
    '/legal/pdn-consent',
    '/legal/terms',
    '/legal/corporate-offer',
    '/legal/charity-offer',
  ];

  return publicRoutes.map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: now,
    changeFrequency: route === '' ? 'daily' : 'weekly',
    priority: route === '' ? 1 : 0.7,
  }));
}
