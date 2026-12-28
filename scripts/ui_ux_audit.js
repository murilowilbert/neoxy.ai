/**
 * Auditoria Estática Anti-AI-Slop de UI/UX — Neoxy.ai
 * Inspirada em funboy322/avoid-ai-design e obsidian/02-Architecture/Design-System-UIUX.md.
 * Verifica componentes da Landing Page para eliminar sinais visuais e textuais genéricos de IA.
 */
const fs = require('fs');
const path = require('path');

const TARGET_FILES = [
  'web/src/pages/LandingPage.tsx',
  'web/src/lib/landingCopy.ts',
  'web/src/components/landing/BentoShowcaseSection.tsx',
  'web/src/components/bento-grid/NeoBentoGridSection.tsx',
  'web/src/components/bento-grid/BentoAutomationCard.tsx',
  'web/src/components/bento-grid/BentoAgendaCard.tsx',
  'web/src/components/bento-grid/BentoInsightsCard.tsx',
  'web/src/components/bento-grid/BentoCustomizationBridge.tsx',
  'web/src/components/bento-grid/BentoRemindersCard.tsx',
  'web/src/components/bento-grid/BentoLandingPageCard.tsx',
  'web/src/components/bento-grid/BentoBrandAndSpeedCards.tsx',
  'web/src/components/bento-grid/BentoNichesAndModularCards.tsx',
  'web/src/components/landing/PhoneScrollStorySection.tsx',
  'web/src/components/landing/IPhone15ProModel.tsx',
  'web/src/components/landing/ServiceInquiryTab.tsx',
  'web/src/components/landing/CommunityContactSection.tsx',
  'web/src/components/landing/PublicPageShell.tsx',
  'web/src/pages/AboutPage.tsx',
  'web/src/pages/ServicesIndexPage.tsx',
  'web/src/pages/ServiceDetailPage.tsx',
  'web/src/components/mobile/ElasticCarousel.tsx',
  'web/src/components/mobile/DeckLoopCarousel.tsx',
  'web/src/components/mobile/MobileHeroShowcase.tsx',
  'web/src/components/mobile/MobileBottomDock.tsx',
  'web/src/components/GlobalSearchPopover.tsx',
  'web/src/components/NotificationsPopover.tsx',
  'web/src/components/CustomDatePicker.tsx',
  'web/src/components/CustomTimePicker.tsx',
  'web/src/components/CustomSelect.tsx',
  'web/src/components/dashboard/WhatsAppInboxTab.tsx',
  'web/src/components/dashboard/WhatsAppContactsTab.tsx',
  'web/src/components/dashboard/AgendaViewTab.tsx',
  'web/src/components/dashboard/AgendaWeekView.tsx',
  'web/src/components/dashboard/BillingTab.tsx',
  'web/src/components/dashboard/ClientsTab.tsx',
  'web/src/components/dashboard/CompanyHoursTab.tsx',
  'web/src/components/dashboard/PromotionsTab.tsx',
  'web/src/components/dashboard/SalesTab.tsx',
  'web/src/components/dashboard/sales/SaleQuoteModal.tsx',
  'web/src/components/dashboard/sales/GenerateBillingModal.tsx',
  'web/src/components/dashboard/sales/SalesFormConfigModal.tsx',
  'web/src/components/dashboard/sales/PixQrCodeModal.tsx',
  'web/src/components/dashboard/sales/AttachmentCardAndViewer.tsx',
  'web/src/components/dashboard/WebLinksTab.tsx',
  'web/src/components/CnpjLookupField.tsx',
  'web/src/components/SmoothHeightContainer.tsx',
  'web/src/components/UfSelectField.tsx',
  'web/src/components/NumberField.tsx',
  'web/src/components/dashboard/linkhub/PhoneMockupFrame.tsx',
  'web/src/components/dashboard/linkhub/ImageFrameEditor.tsx',
  'web/src/components/dashboard/linkhub/LinkHubSectionInsightsPopover.tsx',
  'web/src/components/dashboard/linkhub/LinkHubThemeStudio.tsx',
  'web/src/components/dashboard/linkhub/LinkHubBlocksEditor.tsx',
  'web/src/components/linkhub/LinkHubButtonModules.tsx',
  'web/src/components/linkhub/LinkHubMedia.tsx',
  'web/src/components/linkhub/LinkHubAdvancedCarousels.tsx',
  'web/src/pages/PublicLinkHubPage.tsx',
  'web/src/components/WhatsAppContactPickerPopover.tsx',
  'web/src/pages/DashboardPage.tsx',
  'web/src/components/dashboard/superadmin/SuperAdminConsole.tsx',
  'web/src/components/dashboard/superadmin/AdminAiBehaviorTab.tsx',
  'web/src/components/dashboard/superadmin/AdminModulesTab.tsx',
  'web/src/components/dashboard/superadmin/AdminFieldsTab.tsx',
  'web/src/components/dashboard/superadmin/AdminAgendaTab.tsx',
  'web/src/components/dashboard/prospecting/ProspectingTab.tsx',
  'web/src/components/dashboard/prospecting/ProspectMapPicker.tsx',
  'web/src/components/dashboard/prospecting/ProspectSearchModal.tsx',
  'web/src/components/dashboard/prospecting/ProspectConfigModal.tsx',
  'web/src/components/dashboard/prospecting/ProspectLeadDetailDrawer.tsx',
  'web/src/components/dashboard/prospecting/ProspectOutreachPreviewModal.tsx'
];

const RULES = [
  {
    id: 'P0-SPARKLES-BADGE',
    desc: 'Ícone decorativo Sparkles usado como clichê de IA',
    pattern: /<Sparkles\b|\bSparkles\b/g
  },
  {
    id: 'P0-GRADIENT-TEXT',
    desc: 'Gradiente em texto (bg-clip-text text-transparent)',
    pattern: /bg-clip-text/g
  },
  {
    id: 'P1-AI-BUZZWORDS',
    desc: 'Vocabulário clichê de IA / marketing vazio',
    pattern: /\b(revolucion[ae]|disruptiv[oa]|next-gen|empower|synergy|ecossistema robusto|solu[çc][ãa]o definitiva|NEO Humanizer ativo|Motor NEO AI)\b/gi
  },
  {
    id: 'P1-DECORATIVE-EMOJI',
    desc: 'Emoji decorativo em interface B2B',
    pattern: /[🚀✨🔥💡🎉⭐👍🤖]/gu
  },
  {
    id: 'P1-PURPLE-SLOP-GLOW',
    desc: 'Gradiente/brilho roxo-índigo clichê de template IA',
    pattern: /\b(from-indigo-|via-purple-|bg-indigo-500|bg-purple-500|text-indigo-400)\b/g
  },
  {
    id: 'P0-UNSAFE-JS-URL',
    desc: 'Link javascript: inseguro',
    pattern: /href\s*=\s*["']\s*javascript:/gi
  },
  {
    id: 'P2-NATIVE-DATETIME-PICKER',
    desc: 'Input nativo date / datetime-local / time do navegador (use CustomDatePicker + CustomTimePicker NEO)',
    skipComments: true,
    pattern: /type\s*=\s*["'](datetime-local|time|date)["']/g
  },
  {
    id: 'P2-LEGACY-MEDPET-COPY',
    desc: 'Texto legado específico de Pet Shop/MedPet vazando em componente genérico',
    pattern: /(Carteira de vacinação|Jejum prévio|Pelagem com nós)/gi
  },
  {
    id: 'P1-INTERNAL-TECH-JARGON',
    desc: 'Jargão técnico interno exposto na interface (use linguagem natural em português)',
    skipComments: true,
    pattern: /\b(gmaps-scraper|PROSPECTING_SCRAPER_URL|futuro 2º chip)\b/gi
  },
  {
    id: 'P1-WATERMARKED-BASEMAP',
    desc: 'Tiles CartoDB com marca d’água (use Esri Light/Dark Gray Canvas minimalista)',
    skipComments: true,
    pattern: /basemaps\.cartocdn\.com/gi
  },
  {
    id: 'P1-VOLT-ON-VOLT-COUNTER',
    desc: 'Inversão Dark Mode ausente em elemento Volt sólido (dark:bg-[#D4FF00] com text-[#D4FF00] sem dark:text-[#0A0A0B]/#09090B)',
    skipComments: true,
    testLine: (line) =>
      /dark:bg-\[#D4FF00\](?!\/)/.test(line) &&
      /text-\[#D4FF00\]/.test(line) &&
      !/dark:text-\[#0[9aA]0[9aA]0[bB]\]/.test(line)
  },
  {
    id: 'P2-RAW-ACCENT-CHECKBOX',
    desc: 'Checkbox nativo com Tailwind accent-* (use o componente/classe padrão .nx-checkbox)',
    skipComments: true,
    pattern: /\baccent-(?:black|lime|emerald|blue|neutral|zinc|indigo|slate|gray)-\d+/g
  },
  {
    id: 'P0-UNSAFE-TARGET-BLANK',
    desc: 'window.open(..., "_blank") sem noopener (risco OWASP de tabnabbing)',
    skipComments: true,
    testLine: (line) =>
      /window\.open\([^)]*['"]_blank['"]/.test(line) &&
      !line.includes('noopener')
  }
];

let totalFindings = 0;

console.log('\n🎨 Iniciando Auditoria UI/UX Anti-AI-Slop (avoid-ai-design)...\n');

for (const rel of TARGET_FILES) {
  const full = path.join(__dirname, '..', rel);
  if (!fs.existsSync(full)) continue;
  const content = fs.readFileSync(full, 'utf8');
  const lines = content.split('\n');

  for (const rule of RULES) {
    lines.forEach((line, idx) => {
      if (rule.skipComments && /^\s*(\*|\/\/|\/\*)/.test(line)) return;
      const matched = rule.testLine ? rule.testLine(line) : rule.pattern.test(line);
      if (matched) {
        totalFindings += 1;
        console.error(`❌ [${rule.id}] ${rel}:${idx + 1} — ${rule.desc}`);
        console.error(`   > ${line.trim()}`);
      }
      if (rule.pattern) rule.pattern.lastIndex = 0;
    });
  }
}

if (totalFindings === 0) {
  console.log(`✅ [PASS] 0 findings de design genérico de IA em ${TARGET_FILES.length} arquivos auditados!\n`);
  process.exit(0);
} else {
  console.error(`\n⚠️  Auditoria UI/UX encontrou ${totalFindings} ponto(s) para corrigir.\n`);
  process.exit(1);
}
