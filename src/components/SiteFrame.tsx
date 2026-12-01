'use client';

import { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

export function SiteFrame({ children, navigation, footer, background }: {
  children: ReactNode;
  navigation: ReactNode;
  footer: ReactNode;
  background: ReactNode;
}) {
  const isInvitation = /^\/join\/[^/]+\/?$/.test(usePathname());
  if (isInvitation) return <main>{children}</main>;
  return <>{background}{navigation}<main style={{ minHeight: 'calc(100vh - 280px)' }}>{children}</main>{footer}</>;
}
