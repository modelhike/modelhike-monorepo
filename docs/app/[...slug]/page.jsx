import { notFound } from 'next/navigation';
import { Document } from '../../components/document';
import { pages } from '../../lib/pages.mjs';

export const dynamicParams = false;

export function generateStaticParams() {
  return pages.filter(({ href }) => href !== '/').map(({ href }) => ({
    slug: href.split('/').filter(Boolean),
  }));
}

async function resolvePage(params) {
  const { slug } = await params;
  const page = pages.find(({ href }) => href === `/${slug.join('/')}/`);
  if (!page) notFound();
  return page;
}

export async function generateMetadata({ params }) {
  const page = await resolvePage(params);
  return { title: page.title, description: page.description || `${page.title} reference for ModelHike.` };
}

export default async function Page({ params }) {
  return <Document page={await resolvePage(params)} />;
}
