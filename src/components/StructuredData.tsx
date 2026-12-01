import { getPlatformSettings } from '@/lib/settings';
import { absoluteUrl, ORGANIZATION_ID, WEBSITE_ID } from '@/lib/seo';

export function StructuredData({ data }: { data: Record<string, unknown> | Array<Record<string, unknown>> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}

export async function SiteStructuredData() {
  const settings = await getPlatformSettings();
  return <StructuredData data={{ '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': ORGANIZATION_ID, name: 'ДоброСанта', url: absoluteUrl(), legalName: settings.operatorName || undefined, ...(settings.inn ? { identifier: { '@type': 'PropertyValue', propertyID: 'ИНН', value: settings.inn } } : {}), ...(settings.contactEmail ? { email: settings.contactEmail } : {}), logo: { '@type': 'ImageObject', url: absoluteUrl('/favicon.svg'), width: 64, height: 64 } },
    { '@type': 'WebSite', '@id': WEBSITE_ID, name: 'ДоброСанта', url: absoluteUrl(), inLanguage: 'ru-RU', publisher: { '@id': ORGANIZATION_ID } },
  ] }} />;
}

export function PageStructuredData({ path, title, description, breadcrumbs, article }: {
  path: string; title: string; description: string; breadcrumbs: Array<{ name: string; path: string }>;
  article?: { published: string; modified: string };
}) {
  return <StructuredData data={{ '@context': 'https://schema.org', '@graph': [
    { '@type': article ? 'Article' : 'WebPage', '@id': `${absoluteUrl(path)}#page`, url: absoluteUrl(path), name: title, headline: title, description,
      inLanguage: 'ru-RU', isPartOf: { '@id': WEBSITE_ID }, ...(article ? { datePublished: article.published, dateModified: article.modified, author: { '@type': 'Organization', name: 'Редакция ДоброСанты', url: absoluteUrl('/guides') }, publisher: { '@id': ORGANIZATION_ID }, mainEntityOfPage: absoluteUrl(path), image: absoluteUrl('/images/hero-winter.jpg') } : {}),
    },
    { '@type': 'BreadcrumbList', itemListElement: breadcrumbs.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: absoluteUrl(item.path) })) },
  ] }} />;
}
import React from 'react';
