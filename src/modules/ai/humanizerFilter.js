/**
 * Humanizer Filter para WhatsApp (Neoxy.ai)
 * Inspirado no repositório open-source blader/humanizer (WikiProject AI Cleanup),
 * adaptado para o português natural de atendimento no WhatsApp.
 *
 * Objetivo: remover padrões artificiais de escrita de IA (sycophancy, travessões excessivos,
 * markdown **negrito** errado para WhatsApp, bullet lists rígidas, fechamentos de call center
 * e vazamentos de vocabulário interno) preservando 100% dos fatos, preços, links e códigos.
 */

const ROBOTIC_OPENERS = [
  /^(?:com certeza!?|certamente!?|sem d[úu]vida(?: alguma)?!?|absolutamente!?)\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/i,
  /^(?:excelente pergunta!?|[óo]tima pergunta!?|que [óo]tima pergunta!?)\s+/i,
  /^(?:fico (?:muito )?feliz em (?:poder )?(?:te )?ajudar[!.,]*)\s+/i,
  /^(?:[ée] um (?:grande )?prazer (?:poder )?(?:te )?atend[êe]-?l[oa][!.,]*)\s+/i,
  /^(?:ser[áa] um (?:grande )?prazer (?:poder )?(?:te )?ajudar[!.,]*)\s+/i,
  /^(?:com todo prazer[!.,]*)\s+/i,
  /^(?:claro,?\s*com certeza[!.,]*)\s+/i,
  /^(?:entendo perfeitamente(?: a sua necessidade)?[!.,]*)\s+/i
];

const ROBOTIC_CLOSERS = [
  /\n*\s*(?:qualquer (?:outra )?d[úu]vida,?\s*)?(?:estou|estamos|fico)\s+[àa]\s+disposi[çc][ãa]o(?:\s+para\s+(?:qualquer\s+esclarecimento|o\s+que\s+precisar))?[!.]*$/i,
  /\n*\s*espero\s+ter\s+ajudado[!.]*$/i,
  /\n*\s*conte\s+sempre\s+conosco[!.]*$/i,
  /\n*\s*fico\s+no\s+aguardo\s+do\s+seu\s+retorno\s+para\s+prosseguirmos[!.]*$/i
];

const INTERNAL_LEAK_REPLACEMENTS = [
  [/\bno\s+(?:nosso\s+)?banco\s+de\s+dados\b/gi, 'por aqui'],
  [/\bna\s+(?:nossa\s+)?planilha(?:\s+de\s+estoque)?\b/gi, 'no nosso estoque'],
  [/\bno\s+(?:nosso\s+)?sistema(?:\s+interno)?\b/gi, 'por aqui'],
  [/\bno\s+nosso\s+cat[áa]logo\s+cadastrado\b/gi, 'no nosso catálogo'],
  [/\bcat[áa]logo\s+cadastrado\b/gi, 'catálogo'],
  [/\bcomo\s+(?:uma\s+)?intelig[êe]ncia\s+artificial,?\s*/gi, ''],
  [/\bcomo\s+(?:um\s+)?assistente\s+virtual,?\s*/gi, '']
];

function capitalizeFirstChar(str) {
  if (!str) return str;
  const match = str.match(/^(\*?)(.)([\s\S]*)$/);
  if (!match) return str;
  return `${match[1]}${match[2].toUpperCase()}${match[3]}`;
}

/**
 * Aplica pós-processamento seguro de humanização em uma resposta pronta para WhatsApp.
 */
function humanizeWhatsAppReply(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';

  let text = rawText.trim();
  if (!text) return '';

  // 0. Remove eventual assinatura de atendente/IA ecoada acidentalmente do histórico (*Nome:* ou IA:)
  text = text.replace(/^(?:\*?[A-ZÀ-Ý][A-Za-zÀ-ÿ]{1,24}:\*?\s*\r?\n+|IA:\s*)/, '').trim();
  if (!text) return '';

  // 1. Converte negrito Markdown padrão (**texto**) para negrito nativo do WhatsApp (*texto*)
  text = text.replace(/\*\*([^*\n]+?)\*\*/g, '*$1*');

  // 2. Remove cabeçalhos Markdown (### Título -> *Título*)
  text = text.replace(/^#{1,4}\s+(.+)$/gm, '*$1*');

  // 3. Remove bullet lists rígidas no início de linhas (- Item ou • Item -> Item)
  // Mantém intactos preços/negritos (*Produto*) verificando espaço obrigatório após hífen/asterisco solto
  text = text.replace(/^[ \t]*(?:[-•]|(?:\*(?=\s)))\s+/gm, '');

  // 4. Remove aberturas bajuladoras quando há conteúdo real logo em seguida
  for (const re of ROBOTIC_OPENERS) {
    const candidate = text.replace(re, '').trim();
    if (candidate.length >= 12) {
      text = capitalizeFirstChar(candidate);
    }
  }

  // 5. Substitui travessões longos (—) excessivos por vírgula ou separação natural
  // (preserva URLs e números intactos)
  text = text.replace(/\s+[—–]\s+/g, ', ');

  // 6. Remove fechamentos robóticos de call center quando a mensagem já tem corpo suficiente
  for (const re of ROBOTIC_CLOSERS) {
    const candidate = text.replace(re, '').trim();
    if (candidate.length >= 24) {
      text = candidate;
    }
  }

  // 7. Neutraliza vazamentos acidentais de vocabulário interno ("banco de dados", "planilha", "sistema")
  for (const [pattern, replacement] of INTERNAL_LEAK_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  // 8. Limpa espaçamento redundante mantendo separação natural de bolhas (\n\n)
  text = text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/,\s*,+/g, ',')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

/**
 * Divide uma resposta humanizada em balões curtos e naturais de WhatsApp (2 a 3 balões quando houver conteúdo).
 * - Preserva respostas curtas / saudações em 1 único balão.
 * - Preserva listas numeradas e valores monetários sem quebrar no meio.
 * - Quando há 1 blocão longo com 2+ frases, separa naturalmente e coloca a pergunta final em um balão próprio.
 */
function splitIntoHumanBubbles(rawText, { maxBubbles = 3, softMaxChars = 155 } = {}) {
  const clean = String(rawText || '').trim();
  if (!clean) return [];

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Protege contra listas numeradas (1. ... \n 2. ...) não serem picadas em excesso
  const hasNumberedList = (txt) => /(?:^|\n)\s*\d+\.\s+/.test(txt);

  const splitSingleParagraph = (para) => {
    if (!para || para.length <= softMaxChars || hasNumberedList(para)) {
      return [para];
    }

    // Protege pontos em abreviações comuns, URLs e decimais/milhares (R$ 1.230,00)
    const PLACEHOLDER = '\u0000DOT\u0000';
    let safe = para
      .replace(/https?:\/\/\S+/g, (url) => url.replace(/\./g, PLACEHOLDER))
      .replace(/\b(Av|R|Dr|Dra|Sr|Sra|Prof|Eng|Ltd|Ltda|S\.A|nº|no|Ex|ex|pág|tel|cep|aprox)\./gi, `$1${PLACEHOLDER}`)
      .replace(/(\d)\.(\d)/g, `$1${PLACEHOLDER}$2`);

    const sentences = safe
      .split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ*"'“\(])/)
      .map((s) => s.replaceAll(PLACEHOLDER, '.').trim())
      .filter(Boolean);

    if (sentences.length < 2) {
      return [para];
    }

    // Se a última frase for uma pergunta, separa-a como balão final natural
    const lastSentence = sentences[sentences.length - 1];
    const lastIsQuestion = /\?\s*["'”)]*$/.test(lastSentence) && sentences.length >= 2;
    let bodySentences = lastIsQuestion ? sentences.slice(0, -1) : sentences;
    const tailBubble = lastIsQuestion ? lastSentence : null;

    const result = [];
    let current = '';
    const bodyLimit = tailBubble ? Math.max(1, maxBubbles - 1) : maxBubbles;

    for (let i = 0; i < bodySentences.length; i++) {
      const s = bodySentences[i];
      if (!current) {
        current = s;
      } else if (
        result.length < bodyLimit - 1 &&
        current.length + 1 + s.length > softMaxChars
      ) {
        result.push(current);
        current = s;
      } else {
        current = `${current} ${s}`;
      }
    }
    if (current) result.push(current);
    if (tailBubble) result.push(tailBubble);

    return result;
  };

  // Se já veio separado em 2+ parágrafos, apenas garante que não haja blocão gigante e respeita maxBubbles
  let rawBubbles = [];
  if (paragraphs.length >= 2) {
    for (const p of paragraphs) {
      if (p.length > 240 && !hasNumberedList(p)) {
        rawBubbles.push(...splitSingleParagraph(p));
      } else {
        rawBubbles.push(p);
      }
    }
  } else {
    rawBubbles = splitSingleParagraph(paragraphs[0]);
  }

  rawBubbles = rawBubbles.map((b) => b.trim()).filter(Boolean);
  if (rawBubbles.length <= maxBubbles) {
    return rawBubbles;
  }

  // Mescla excedente no último balão para nunca virar spam
  const head = rawBubbles.slice(0, maxBubbles - 1);
  const mergedTail = rawBubbles.slice(maxBubbles - 1).join('\n\n');
  return [...head, mergedTail];
}

module.exports = {
  humanizeWhatsAppReply,
  splitIntoHumanBubbles
};
