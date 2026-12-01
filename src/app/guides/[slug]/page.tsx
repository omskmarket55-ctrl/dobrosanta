import { notFound } from 'next/navigation';
import { pageMetadata } from '@/lib/seo';
import { SEO_GUIDES, findGuide } from '@/lib/seo-guides';
import SeoGuide from '@/components/SeoGuide';
export const dynamicParams = false;
export const generateStaticParams = () => SEO_GUIDES.filter(g => g.path.startsWith('/guides/')).map(g => ({ slug: g.path.split('/').pop()! }));
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const guide = findGuide(`/guides/${slug}`); if (!guide) notFound();
  return pageMetadata(guide.path, guide.seoTitle, guide.description);
}
export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const guide = findGuide(`/guides/${slug}`); if (!guide) notFound();
  return <SeoGuide guide={guide} />;
}
