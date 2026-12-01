import Link from 'next/link';
import type { SeoGuide as Guide } from '@/lib/seo-guides';
import { findGuide, GUIDE_DATE } from '@/lib/seo-guides';
import { PageStructuredData, StructuredData } from '@/components/StructuredData';
import { absoluteUrl } from '@/lib/seo';
const label = (path: string) => findGuide(path)?.title ?? ({ '/corporate': 'Тарифы и кабинет компании', '/how-it-works': 'Как работает обмен подарками' }[path] ?? 'Подробнее');
export default function SeoGuide({ guide }: { guide: Guide }) {
  const corporate = guide.path.startsWith('/corporate/');
  const breadcrumbs = [{ name: 'Главная', path: '/' }, { name: corporate ? 'Для компаний' : 'Гиды', path: corporate ? '/corporate' : '/guides' }, { name: guide.title, path: guide.path }];
  return <article className="seo-article container">
    <PageStructuredData path={guide.path} title={guide.title} description={guide.description} breadcrumbs={breadcrumbs} article={{ published: GUIDE_DATE, modified: GUIDE_DATE }} />
    <StructuredData data={{ '@context': 'https://schema.org', '@type': 'FAQPage', '@id': `${absoluteUrl(guide.path)}#faq`, mainEntity: guide.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }} />
    <nav className="seo-breadcrumbs" aria-label="Хлебные крошки">{breadcrumbs.map((b, i) => <span key={b.path}>{i > 0 && <span aria-hidden="true"> / </span>}{i === breadcrumbs.length - 1 ? <span aria-current="page">{b.name}</span> : <Link href={b.path}>{b.name}</Link>}</span>)}</nav>
    <header className="seo-article-header"><span className="eyebrow">{guide.category}</span><h1>{guide.title}</h1><p className="lead">{guide.lead}</p><p className="seo-byline">Редакция ДоброСанты · <time dateTime={GUIDE_DATE}>Обновлено 1 декабря 2026</time></p></header>
    <div className="seo-article-grid"><aside className="seo-toc"><strong>В этом материале</strong><ol>{guide.sections.map((s, i) => <li key={s.heading}><a href={`#section-${i + 1}`}>{s.heading}</a></li>)}</ol><Link href={corporate ? '/corporate/new' : '/corporate'} className="btn btn-primary btn-sm">{corporate ? 'Создать игру для компании' : 'Организовать игру для коллег'}</Link></aside>
      <div className="seo-article-content">{guide.sections.map((s, i) => <section id={`section-${i + 1}`} key={s.heading}><h2>{s.heading}</h2>{s.paragraphs.map(p => <p key={p}>{p}</p>)}{s.list && <ul>{s.list.map(l => <li key={l}>{l}</li>)}</ul>}</section>)}
        <section id="questions"><h2>Частые вопросы</h2>{guide.faq.map(f => <details className="seo-faq" key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</section>
        <section className="card-frost"><h2>Попробуйте ДоброСанту</h2><p>Для общего обмена действуют <Link href="/rules">правила сезона</Link>. Для команды можно создать закрытую игру, выбрать бюджеты и способы получения. Актуальные условия и стоимость доступны на странице компаний.</p><div className="seo-actions"><Link href="/corporate" className="btn btn-primary">Условия для компаний</Link><Link href="/register" className="btn btn-secondary">В общий обмен</Link></div></section>
      </div>
    </div>
    <section className="seo-related"><h2>Читайте также</h2><div className="grid-2">{guide.related.map(path => <Link className="card card-interactive" key={path} href={path}>{label(path)} <span aria-hidden="true">↗</span></Link>)}</div></section>
  </article>;
}
