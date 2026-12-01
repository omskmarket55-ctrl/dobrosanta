import type { Metadata } from 'next';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import './globals.css';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { SnowfallLayer } from '@/components/SnowfallLayer';
import { SiteFrame } from '@/components/SiteFrame';

const appUrl = process.env.APP_URL ?? 'https://dobrosanta.ru';

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: 'ДоброСанта — Подари чудо, получи чудо',
    template: '%s — ДоброСанта',
  },
  description:
    'Новогодняя платформа взаимного обмена подарками, закрытых корпоративных игр и прозрачной помощи приютам для животных.',
  icons: {
    icon: '/favicon.svg',
  },
  openGraph: {
    type: 'website',
    locale: 'ru_RU',
    url: appUrl,
    siteName: 'ДоброСанта',
    title: 'ДоброСанта — Стань чьим-то новогодним чудом',
    description:
      'Бесплатный общий обмен подарками по трём диапазонам стоимости, корпоративный Тайный Санта для компаний и помощь животным.',
    images: [{ url: '/images/hero-winter.jpg', width: 1408, height: 768, alt: 'ДоброСанта' }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <SiteFrame navigation={<Navbar />} footer={<Footer />} background={<SnowfallLayer />}>
          {children}
        </SiteFrame>
      </body>
    </html>
  );
}
