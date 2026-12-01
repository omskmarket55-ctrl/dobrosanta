import type { Metadata } from 'next';

// Search and social URLs must remain production URLs, even in a local build.
export const SITE_URL = 'https://dobrosanta.ru';
export const SITE_NAME = 'ДоброСанта';
export const ORGANIZATION_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;
export const SOCIAL_IMAGE = '/images/hero-winter.jpg';
export const absoluteUrl = (path = '/') => new URL(path, SITE_URL).toString();

export function pageMetadata(path: string, title: string, description: string, image = SOCIAL_IMAGE): Metadata {
  const socialTitle = `${title} — ${SITE_NAME}`;
  return {
    title, description,
    alternates: { canonical: absoluteUrl(path) },
    openGraph: {
      type: 'website', locale: 'ru_RU', siteName: SITE_NAME,
      url: absoluteUrl(path), title: socialTitle, description,
      images: [{ url: absoluteUrl(image), ...(image === '/images/charity-paws.jpg' ? { width: 1200, height: 896 } : { width: 1376, height: 768 }), alt: socialTitle }],
    },
    twitter: { card: 'summary_large_image', title: socialTitle, description, images: [absoluteUrl(image)] },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 } },
  };
}

export function privateMetadata(title: string): Metadata {
  return {
    title,
    robots: { index: false, follow: false, noarchive: true, googleBot: { index: false, follow: false, noimageindex: true } },
    // Do not inherit the home page's canonical for account-specific URLs.
    alternates: { canonical: null },
  };
}

export const PUBLIC_PAGE_PATHS = ['/', '/corporate', '/how-it-works', '/rules', '/charity', '/charity/reports', '/support', '/guides', '/legal/privacy', '/legal/pdn-consent', '/legal/terms', '/legal/corporate-offer', '/legal/charity-offer'] as const;
