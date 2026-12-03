import ClientDiagnostics from '@/components/ClientDiagnostics';
import type { Metadata } from 'next';
import { pageMetadata, SITE_URL } from '@/lib/seo';
import { SiteStructuredData } from '@/components/StructuredData';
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

export const metadata: Metadata = {
  ...pageMetadata('/', 'Тайный Санта онлайн — обмен подарками', 'Играйте в Тайного Санту онлайн: загадайте подарок, выберите бюджет и участвуйте в обмене. Для коллег — закрытая игра с настройками и приглашениями.'),
  metadataBase: new URL(SITE_URL),
  title: { default: 'Тайный Санта онлайн — обмен подарками — ДоброСанта', template: '%s — ДоброСанта' },
  icons: { icon: '/favicon.svg' },
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}),
    ...(process.env.YANDEX_SITE_VERIFICATION ? { yandex: process.env.YANDEX_SITE_VERIFICATION } : {}),
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <ClientDiagnostics />
        <SiteStructuredData />
        <SiteFrame navigation={<Navbar />} footer={<Footer />} background={<SnowfallLayer />}>
          {children}
        </SiteFrame>
      </body>
    </html>
  );
}
