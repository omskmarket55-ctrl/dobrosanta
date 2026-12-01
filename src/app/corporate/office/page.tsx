import { pageMetadata } from '@/lib/seo';
import { findGuide } from '@/lib/seo-guides';
import SeoGuide from '@/components/SeoGuide';
const guide = findGuide('/corporate/office')!;
export const metadata = pageMetadata(guide.path, guide.seoTitle, guide.description);
export default function Page() { return <SeoGuide guide={guide} />; }
