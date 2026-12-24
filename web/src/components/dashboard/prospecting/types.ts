export type ProspectStatus =
  | 'NEW'
  | 'APPROVED'
  | 'QUEUED'
  | 'CONTACTED'
  | 'INTERESTED'
  | 'HOT'
  | 'REJECTED'
  | 'OPT_OUT'
  | 'DISCARDED'
  | 'CONVERTED';

export interface ProspectSearch {
  id: string;
  tenantId: string;
  title: string;
  niche: string;
  city: string;
  state?: string | null;
  neighborhood?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  radiusKm: number;
  maxResults: number;
  status: 'PENDING' | 'RUNNING' | 'ENRICHING' | 'COMPLETED' | 'FAILED';
  scraperJobId?: string | null;
  errorMessage?: string | null;
  totalFound: number;
  importedCount: number;
  createdAt: string;
  updatedAt: string;
  _count?: { leads: number };
}

export interface ProspectLead {
  id: string;
  tenantId: string;
  searchId?: string | null;
  placeId?: string | null;
  name: string;
  category?: string | null;
  address?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  distanceKm?: number | null;
  googleMapsUrl?: string | null;
  photoUrl?: string | null;
  rating?: number | null;
  reviewCount: number;
  openingHoursJson?: string | null;
  phone?: string | null;
  whatsappPhone?: string | null;
  hasWhatsApp?: boolean | null;
  email?: string | null;
  website?: string | null;
  instagramUrl?: string | null;
  facebookUrl?: string | null;
  socialLinksJson?: string | null;
  enrichedAt?: string | null;
  status: ProspectStatus;
  outreachChannel?: 'WHATSAPP' | 'EMAIL' | 'BOTH' | null;
  firstMessageDraft?: string | null;
  lastMessageSentAt?: string | null;
  lastReplyAt?: string | null;
  aiSummary?: string | null;
  aiClassificationReason?: string | null;
  promotedToInboxAt?: string | null;
  convertedClientId?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  search?: { id: string; title: string; niche: string; city: string; radiusKm?: number } | null;
}

export interface ProspectingConfig {
  offerPitch: string;
  targetAudience: string;
  qualificationCriteria: string;
  objectionHandling: string;
  messageMode: 'AI_PERSONALIZED' | 'FIXED_TEMPLATE';
  fixedTemplate: string;
  channels: {
    whatsapp: boolean;
    email: boolean;
  };
  dailyLimit: number;
  minDelaySeconds: number;
  maxDelaySeconds: number;
  windowStartHour: number;
  windowEndHour: number;
  whatsappInstanceOverride: string;
  paused: boolean;
}

export interface ProspectingUsage {
  scraper: {
    configured: boolean;
    online: boolean;
    baseUrl: string;
    error?: string | null;
  };
  dailyUsed: number;
  dailyLimit: number;
  dailyRemaining: number;
  queuedCount: number;
  paused: boolean;
  withinWindow: boolean;
  currentHour: number;
  windowStartHour: number;
  windowEndHour: number;
  queueStats: {
    running: boolean;
    pendingCount: number;
    completedCount: number;
    failedCount: number;
    sentLastHour: number;
  };
}

export interface ProspectCounts {
  all: number;
  NEW: number;
  APPROVED: number;
  QUEUED: number;
  CONTACTED: number;
  INTERESTED: number;
  REJECTED: number;
  CONVERTED: number;
}

export interface OutreachPreviewItem {
  lead: ProspectLead;
  draft: string;
  hasWhatsApp?: boolean | null;
  isOptedOut: boolean;
  resolvedChannel: 'WHATSAPP' | 'EMAIL' | 'BOTH' | 'NONE';
  warning?: string | null;
}

export interface ProspectOptOutItem {
  id: string;
  phone?: string | null;
  email?: string | null;
  placeId?: string | null;
  reason?: string | null;
  createdAt: string;
}

export const PROSPECT_STATUS_META: Record<
  ProspectStatus,
  { label: string; pillClass: string; dotClass: string }
> = {
  NEW: {
    label: 'Novo',
    pillClass:
      'bg-zinc-200/80 text-zinc-700 border-zinc-300 dark:bg-zinc-700/40 dark:text-zinc-300 dark:border-zinc-600/50',
    dotClass: 'bg-zinc-500'
  },
  APPROVED: {
    label: 'Aprovado',
    pillClass:
      'bg-sky-100/90 text-sky-800 border-sky-200 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/35',
    dotClass: 'bg-sky-500'
  },
  QUEUED: {
    label: 'Na fila',
    pillClass:
      'bg-amber-100/90 text-amber-800 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/35',
    dotClass: 'bg-amber-500'
  },
  CONTACTED: {
    label: 'Em contato',
    pillClass:
      'bg-violet-100/90 text-violet-800 border-violet-200 dark:bg-violet-500/20 dark:text-violet-300 dark:border-violet-500/35',
    dotClass: 'bg-violet-500'
  },
  INTERESTED: {
    label: 'Interessado',
    pillClass:
      'bg-emerald-100/90 text-emerald-800 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/35',
    dotClass: 'bg-emerald-500'
  },
  HOT: {
    label: 'Lead Quente',
    pillClass:
      'bg-[#D4FF00]/80 text-[#0A0A0B] border-[#99B800]/60 dark:bg-[#D4FF00]/25 dark:text-[#D4FF00] dark:border-[#D4FF00]/50',
    dotClass: 'bg-emerald-500 dark:bg-[#D4FF00]'
  },
  CONVERTED: {
    label: 'Convertido',
    pillClass:
      'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-500/25 dark:text-emerald-200 dark:border-emerald-500/40',
    dotClass: 'bg-emerald-600'
  },
  REJECTED: {
    label: 'Recusado',
    pillClass:
      'bg-rose-100/80 text-rose-800 border-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/35',
    dotClass: 'bg-rose-500'
  },
  OPT_OUT: {
    label: 'Não contatar',
    pillClass:
      'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-500/25 dark:text-rose-200 dark:border-rose-500/40',
    dotClass: 'bg-rose-600'
  },
  DISCARDED: {
    label: 'Descartado',
    pillClass:
      'bg-zinc-200/60 text-zinc-600 border-zinc-300/80 dark:bg-zinc-800/60 dark:text-zinc-400 dark:border-zinc-700/60',
    dotClass: 'bg-zinc-400'
  }
};
