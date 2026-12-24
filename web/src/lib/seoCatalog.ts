import rawCatalog from './seoCatalog.json';

export interface SeoFaqItem {
  q: string;
  a: string;
}

export interface SeoBrand {
  name: string;
  legalName: string;
  alternateName: string;
  siteUrl: string;
  email: string;
  phoneDisplay: string;
  phoneDisplayIntl: string;
  phoneE164: string;
  whatsappUrl: string;
  communityWhatsappUrl: string;
  instagramUrl: string;
  facebookUrl: string;
  logoPath: string;
  faviconPath: string;
  areaServed: string;
  inLanguage: string;
  hoursDisplay: string;
}

export interface SeoPageMeta {
  path: string;
  title: string;
  description: string;
  ogImage: string;
  ogImageAlt: string;
  priority: string;
  changefreq: string;
}

export interface SeoServiceItem {
  slug: string;
  path: string;
  name: string;
  shortName: string;
  category: string;
  title: string;
  description: string;
  ogImage: string;
  screenImage: string;
  screenAlt: string;
  directAnswer: string;
  whatIs: string[];
  forWho: string[];
  howItWorks: Array<{ title: string; detail: string }>;
  timeline: { summary: string; details: string };
  howToHire: { summary: string; priceSummary: string; steps: string[] };
  faqs: SeoFaqItem[];
  relatedSlugs: string[];
}

export interface SeoCatalog {
  brand: SeoBrand;
  pages: {
    home: SeoPageMeta;
    about: SeoPageMeta;
    services: SeoPageMeta;
  };
  plans: Array<{
    name: string;
    subhead: string;
    price: string;
    priceNumber: number;
    period: string;
    badge?: string;
    description: string;
    features: string[];
    cta: string;
    featured: boolean;
  }>;
  billingPolicy: {
    title: string;
    paymentSummary: string;
    cancellationSummary: string;
    items: Array<{ label: string; text: string }>;
  };
  homeFaqs: SeoFaqItem[];
  services: SeoServiceItem[];
  about: {
    directAnswer: string;
    mission: string;
    pillars: Array<{ title: string; body: string }>;
    howWeWork: Array<{ title: string; detail: string }>;
    faqs: SeoFaqItem[];
  };
}

export const SEO_CATALOG = rawCatalog as SeoCatalog;
export const NEO_BRAND = SEO_CATALOG.brand;

export function getCanonicalBaseUrl(): string {
  return NEO_BRAND.siteUrl.replace(/\/+$/, '');
}

export function getServiceBySlug(slug: string): SeoServiceItem | undefined {
  const clean = String(slug || '').trim().toLowerCase();
  return SEO_CATALOG.services.find((s) => s.slug === clean);
}

export function buildOrganizationJsonLd(siteUrl = getCanonicalBaseUrl()) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: NEO_BRAND.name,
    alternateName: NEO_BRAND.alternateName,
    url: siteUrl,
    logo: `${siteUrl}${NEO_BRAND.logoPath}`,
    email: NEO_BRAND.email,
    telephone: NEO_BRAND.phoneE164,
    sameAs: [NEO_BRAND.instagramUrl, NEO_BRAND.facebookUrl],
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'sales',
        telephone: NEO_BRAND.phoneE164,
        email: NEO_BRAND.email,
        availableLanguage: ['Portuguese', 'English', 'Spanish'],
        areaServed: NEO_BRAND.areaServed
      }
    ]
  };
}

export function buildWebSiteJsonLd(siteUrl = getCanonicalBaseUrl()) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: NEO_BRAND.legalName,
    alternateName: NEO_BRAND.alternateName,
    url: siteUrl,
    inLanguage: NEO_BRAND.inLanguage
  };
}

export function buildBreadcrumbJsonLd(
  siteUrl: string,
  items: Array<{ name: string; path: string }>
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${siteUrl}${item.path === '/' ? '/' : item.path}`
    }))
  };
}

export function buildFaqJsonLd(faqs: SeoFaqItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a
      }
    }))
  };
}

export function buildServiceJsonLd(siteUrl: string, service: SeoServiceItem) {
  const isWhatsapp = service.slug === 'ia-whatsapp';
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: service.name,
    serviceType: service.category,
    description: service.directAnswer,
    url: `${siteUrl}${service.path}`,
    image: `${siteUrl}${service.ogImage}`,
    areaServed: {
      '@type': 'Country',
      name: 'Brasil'
    },
    provider: {
      '@type': 'Organization',
      name: NEO_BRAND.name,
      url: siteUrl,
      telephone: NEO_BRAND.phoneE164,
      email: NEO_BRAND.email
    },
    ...(isWhatsapp
      ? {
          offers: SEO_CATALOG.plans.map((plan) => ({
            '@type': 'Offer',
            name: `Plano ${plan.name} — IA para WhatsApp NEO`,
            priceCurrency: 'BRL',
            price: String(plan.priceNumber),
            url: `${siteUrl}/#planos`,
            availability: 'https://schema.org/InStock'
          }))
        }
      : {})
  };
}

export function buildOfferCatalogJsonLd(siteUrl = getCanonicalBaseUrl()) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'NEO | Soluções Digitais, IA Multicanal e Software',
    serviceType: 'Software e Inteligência Artificial',
    url: siteUrl,
    areaServed: { '@type': 'Country', name: 'Brasil' },
    provider: {
      '@type': 'Organization',
      name: NEO_BRAND.name,
      url: siteUrl
    },
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Serviços NEO',
      itemListElement: SEO_CATALOG.services.map((s) => ({
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: s.name,
          description: s.directAnswer,
          url: `${siteUrl}${s.path}`
        }
      }))
    }
  };
}
