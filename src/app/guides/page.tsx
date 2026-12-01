import Link from 'next/link';
import { pageMetadata } from '@/lib/seo';
import { SEO_GUIDES } from '@/lib/seo-guides';
import { PageStructuredData } from '@/components/StructuredData';
export const metadata = pageMetadata('/guides', 'Гиды по Тайному Санте: правила, подарки и игры', 'Практические материалы ДоброСанты: как организовать Тайного Санту, провести жеребьёвку, выбрать подарок и подготовить обмен в офисе или удалённой команде.');
export default function GuidesPage() {
  return <div className="section container"><PageStructuredData path="/guides" title="Гиды по Тайному Санте" description="Практические материалы для участников и организаторов обмена подарками" breadcrumbs={[{ name: 'Главная', path: '/' }, { name: 'Гиды', path: '/guides' }]} /><span className="eyebrow">Для участников и организаторов</span><h1 className="h1-hero">Гиды по Тайному Санте</h1><p className="lead" style={{ maxWidth: 850, margin: '20px 0 36px' }}>Как договориться о правилах, выбрать подарок и провести обмен без лишней путаницы. Описываем реальные возможности сервиса и отдельно объясняем условия офисной передачи и получения в ПВЗ.</p><div className="grid-2">{SEO_GUIDES.map(g => <Link href={g.path} key={g.path} className="card card-interactive"><span className="eyebrow">{g.category}</span><h2 className="h3-card" style={{ margin: '14px 0' }}>{g.title}</h2><p>{g.description}</p><span className="seo-read-more">Читать материал ↗</span></Link>)}</div></div>;
}
