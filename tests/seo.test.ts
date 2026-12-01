import { describe, it, expect } from 'vitest';
import { pageMetadata, privateMetadata } from '@/lib/seo';
import sitemap from '@/app/sitemap';
import { renderToStaticMarkup } from 'react-dom/server';
import { StructuredData } from '@/components/StructuredData';
import React from 'react';

describe('search metadata contract', () => {
  it('uses the production canonical and page-specific social URL', () => {
    const meta = pageMetadata('/corporate/office', 'Тайный Санта в офисе', 'Описание офисного обмена');
    expect(meta.alternates?.canonical).toBe('https://dobrosanta.ru/corporate/office');
    expect(meta.openGraph?.url).toBe(meta.alternates?.canonical);
    expect(meta.description).toBe('Описание офисного обмена');
  });
  it('excludes private pages from indexing and removes the inherited canonical', () => {
    const meta = privateMetadata('Личный кабинет');
    expect(meta.robots).toMatchObject({ index: false, follow: false });
    expect(meta.alternates?.canonical).toBeNull();
  });
  it('never includes private routes or development hosts in the sitemap', () => {
    const map = sitemap();
    expect(new Set(map.map(p => p.url)).size).toBe(map.length);
    for (const page of map) {
      expect(page.url).toMatch(/^https:\/\/dobrosanta\.ru\//);
      expect(new URL(page.url).pathname).not.toMatch(/^\/(api|account|admin|org|join|payments|documents|login|register)(\/|$)|^\/corporate\/new/);
    }
  });
  it('prevents configurable text from terminating a JSON-LD script', () => {
    const html = renderToStaticMarkup(React.createElement(StructuredData, { data: { name: '</script><img src=x onerror=alert(1)>' } }));
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    const json = html.replace(/^.*?>/, '').replace(/<\/script>$/, '');
    expect(JSON.parse(json).name).toBe('</script><img src=x onerror=alert(1)>');
    expect(json).not.toContain('<');
  });
});
