import type { Metadata } from 'next';
import { Manrope, Lora } from 'next/font/google';
import './globals.css';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { SnowfallLayer } from '@/components/SnowfallLayer';

const manrope = Manrope({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
});

const lora = Lora({
  subsets: ['latin', 'cyrillic'],
  weight: ['500', '600', '700'],
  variable: '--font-lora',
  display: 'swap',
});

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
    <html lang="ru" className={`${manrope.variable} ${lora.variable}`}>
      <body>
        <SnowfallLayer />
        <Navbar />
        <main style={{ minHeight: 'calc(100vh - 280px)' }}>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
