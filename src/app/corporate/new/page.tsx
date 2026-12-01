import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import CorporateNewForm from '@/components/CorporateNewForm';

export default async function CorporateNewPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const { plan } = await searchParams;
  const user = await getCurrentUser();
  if (user?.corporateOnly) redirect('/account');
  if (!user) {
    const next = `/corporate/new${plan ? `?plan=${encodeURIComponent(plan)}` : ''}`;
    redirect(`/register?next=${encodeURIComponent(next)}`);
  }
  return (
    <Suspense fallback={<div className="section container">Загрузка...</div>}>
      <CorporateNewForm />
    </Suspense>
  );
}
