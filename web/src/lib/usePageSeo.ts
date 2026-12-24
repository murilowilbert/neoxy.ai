import { useEffect } from 'react';
import { getCanonicalBaseUrl, NEO_BRAND } from './seoCatalog';

interface UsePageSeoOptions {
  title: string;
  description: string;
  path: string;
  ogImage: string;
  ogImageAlt: string;
  jsonLd: Array<Record<string, any>>;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function usePageSeo({
  title,
  description,
  path,
  ogImage,
  ogImageAlt,
  jsonLd
}: UsePageSeoOptions) {
  useEffect(() => {
    const siteUrl = getCanonicalBaseUrl();
    const canonicalUrl = `${siteUrl}${path === '/' ? '/' : path}`;
    const absoluteImage = ogImage.startsWith('http') ? ogImage : `${siteUrl}${ogImage}`;

    document.documentElement.lang = 'pt-BR';
    document.title = title;

    upsertMeta('name', 'description', description);
    upsertLink('canonical', canonicalUrl);

    upsertMeta('property', 'og:type', 'website');
    upsertMeta('property', 'og:locale', 'pt_BR');
    upsertMeta('property', 'og:site_name', NEO_BRAND.legalName);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', absoluteImage);
    upsertMeta('property', 'og:image:width', '1200');
    upsertMeta('property', 'og:image:height', '630');
    upsertMeta('property', 'og:image:alt', ogImageAlt);

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', absoluteImage);
    upsertMeta('name', 'twitter:image:alt', ogImageAlt);

    document.head
      .querySelectorAll('script[type="application/ld+json"][data-neo-seo="1"]')
      .forEach((node) => node.remove());

    for (const block of jsonLd) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-neo-seo', '1');
      script.textContent = JSON.stringify(block);
      document.head.appendChild(script);
    }
  }, [title, description, path, ogImage, ogImageAlt, jsonLd]);
}
