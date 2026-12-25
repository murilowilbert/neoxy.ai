/**
 * NEO UI/UX Judge — Sonda DOM de Geometria, Espaçamento, Contraste e Ergonomia
 * Uso: injetar no contexto da página no navegador e executar `window.__neoUiUxProbe()`.
 * Somente leitura — nunca altera o DOM nem o estado da aplicação.
 */
(function installNeoUiUxProbe() {
  function parseRgb(str) {
    if (!str || str === 'transparent') return null;
    const m = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : Number(m[4]);
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
  }

  function luminance(rgb) {
    if (!rgb) return 0;
    const norm = [rgb.r, rgb.g, rgb.b].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * norm[0] + 0.7152 * norm[1] + 0.0722 * norm[2];
  }

  function contrastRatio(fg, bg) {
    const l1 = luminance(fg);
    const l2 = luminance(bg);
    const hi = Math.max(l1, l2);
    const lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }

  function effectiveBg(el) {
    let cur = el;
    while (cur && cur !== document.documentElement) {
      const c = parseRgb(getComputedStyle(cur).backgroundColor);
      if (c && c.a >= 0.85) return c;
      cur = cur.parentElement;
    }
    return parseRgb(getComputedStyle(document.body).backgroundColor) || { r: 246, g: 246, b: 244, a: 1 };
  }

  function isVisible(el) {
    if (!el || !(el instanceof HTMLElement)) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }

  function describeEl(el) {
    const tag = el.tagName.toLowerCase();
    const tid = el.getAttribute('data-testid');
    const aria = el.getAttribute('aria-label');
    const cls = typeof el.className === 'string'
      ? el.className.trim().split(/\s+/).slice(0, 4).join('.')
      : '';
    const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 42);
    return {
      tag,
      ...(tid ? { testId: tid } : {}),
      ...(aria ? { ariaLabel: aria } : {}),
      ...(cls ? { classes: cls } : {}),
      ...(txt ? { text: txt } : {})
    };
  }

  function isDarkThemeActive() {
    if (document.documentElement.classList.contains('dark')) return true;
    if (document.documentElement.getAttribute('data-theme') === 'dark') return true;
    const bodyBg = parseRgb(getComputedStyle(document.body).backgroundColor);
    return Boolean(bodyBg && bodyBg.a >= 0.5 && luminance(bodyBg) < 0.18);
  }

  function runProbe() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw < 768;
    const isDark = isDarkThemeActive();

    const report = {
      meta: {
        url: window.location.href,
        viewport: { width: vw, height: vh, isMobile },
        theme: isDark ? 'dark' : 'light',
        timestamp: new Date().toISOString()
      },
      horizontalOverflow: {
        hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        offenders: []
      },
      emptyVoids: [],
      misalignedBars: [],
      wrappedButtons: [],
      clippedElements: [],
      smallTapTargets: [],
      smallMobileInputs: [],
      nativeControls: [],
      brokenImages: [],
      darkModeLightLeaks: [],
      lowContrastText: [],
      unmaskedHorizontalScrollers: [],
      greyControlsInWhiteModals: [],
      rawBrowserCheckboxes: [],
      mobileGiantShortInputs: [],
      uncontainedFloatingStrips: []
    };

    // 1. Overflow horizontal — maiores infratores
    if (report.horizontalOverflow.hasOverflow) {
      const seen = new Set();
      document.querySelectorAll('*').forEach((el) => {
        if (!isVisible(el) || report.horizontalOverflow.offenders.length >= 12) return;
        const r = el.getBoundingClientRect();
        if (r.right > vw + 2) {
          const sig = el.tagName + ':' + Math.round(r.right) + ':' + (el.className || '');
          if (seen.has(sig)) return;
          seen.add(sig);
          report.horizontalOverflow.offenders.push({
            ...describeEl(el),
            left: Math.round(r.left),
            right: Math.round(r.right),
            overflowPx: Math.round(r.right - vw)
          });
        }
      });
    }

    // 2. Blocos muito vazios / espaços mortos (cards & containers)
    const cardSelector = 'section, article, [class*="rounded-2xl"], [class*="rounded-3xl"], [role="dialog"]';
    document.querySelectorAll(cardSelector).forEach((card) => {
      if (!isVisible(card) || report.emptyVoids.length >= 15) return;
      const r = card.getBoundingClientRect();
      if (r.height < 280 || r.width < 220) return;
      if (card.closest('svg') || card.getAttribute('aria-hidden') === 'true') return;

      const style = getComputedStyle(card);
      const padBottom = parseFloat(style.paddingBottom) || 0;
      const hasBorder = (parseFloat(style.borderTopWidth) || 0) > 0 || (parseFloat(style.borderBottomWidth) || 0) > 0;
      const bg = parseRgb(style.backgroundColor);
      const looksLikeCard = hasBorder || Boolean(bg && bg.a >= 0.4);
      if (!looksLikeCard) return;

      let minTop = Infinity;
      let maxBottom = -Infinity;
      let contentCount = 0;

      const descendants = card.querySelectorAll('*');
      descendants.forEach((child) => {
        if (!isVisible(child)) return;
        const cr = child.getBoundingClientRect();
        if (cr.width <= 0 || cr.height <= 0) return;
        // Ignora overlays decorativos que ocupam o card inteiro
        const cs = getComputedStyle(child);
        if (cs.position === 'absolute' && cr.height >= r.height * 0.85 && cr.width >= r.width * 0.85) return;
        const hasOwnText = Array.from(child.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
        const isMediaOrControl = /^(IMG|SVG|CANVAS|VIDEO|INPUT|TEXTAREA|SELECT|BUTTON)$/.test(child.tagName);
        if (!hasOwnText && !isMediaOrControl) return;
        contentCount += 1;
        minTop = Math.min(minTop, cr.top);
        maxBottom = Math.max(maxBottom, cr.bottom);
      });

      if (contentCount === 0) return;
      const bottomVoid = Math.max(0, r.bottom - padBottom - maxBottom);
      const spanRatio = Math.max(0, (maxBottom - minTop) / r.height);
      const isShortDialog = card.getAttribute('role') === 'dialog' && r.height > vh * 0.9;
      if (!isShortDialog && (bottomVoid >= 110 || (r.height >= 340 && spanRatio < 0.45))) {
        report.emptyVoids.push({
          ...describeEl(card),
          cardHeight: Math.round(r.height),
          cardWidth: Math.round(r.width),
          bottomVoidPx: Math.round(bottomVoid),
          verticalFillPct: Math.round(spanRatio * 100),
          contentNodes: contentCount
        });
      }
    });

    // 3. Toolbars / headers desalinhados horizontalmente
    document.querySelectorAll('header, [role="toolbar"], .nx-toolbar').forEach((bar) => {
      if (!isVisible(bar) || report.misalignedBars.length >= 10) return;
      const controls = Array.from(bar.querySelectorAll('button, a, input, [role="combobox"]')).filter((el) => {
        if (!isVisible(el)) return false;
        const r = el.getBoundingClientRect();
        return r.height >= 24 && r.height <= 64 && el.parentElement === bar;
      });
      if (controls.length < 3) return;
      const centers = controls.map((el) => {
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2;
      });
      const minC = Math.min(...centers);
      const maxC = Math.max(...centers);
      if (maxC - minC >= 8 && maxC - minC <= 40) {
        report.misalignedBars.push({
          ...describeEl(bar),
          baselineDriftPx: Math.round(maxC - minC),
          controlCount: controls.length
        });
      }
    });

    // 4. Botões com rótulo quebrando em 2+ linhas
    document.querySelectorAll('button, a[role="button"]').forEach((btn) => {
      if (!isVisible(btn) || report.wrappedButtons.length >= 12) return;
      const r = btn.getBoundingClientRect();
      if (r.height > 76 || r.height < 20) return;
      const text = (btn.innerText || '').trim();
      if (!text || text.length > 48 || text.includes('\n')) return;
      const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (!node.textContent || !node.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rects = Array.from(range.getClientRects()).filter((cr) => cr.width > 1 && cr.height > 1);
        if (rects.length >= 2) {
          report.wrappedButtons.push({
            ...describeEl(btn),
            lines: rects.length,
            buttonHeight: Math.round(r.height),
            buttonWidth: Math.round(r.width)
          });
          break;
        }
      }
    });

    // 5. Elementos interativos cortados por ancestral com overflow hidden/clip
    document.querySelectorAll('button, input, select, [role="listbox"], [role="menu"], [role="dialog"]').forEach((el) => {
      if (!isVisible(el) || report.clippedElements.length >= 12) return;
      const r = el.getBoundingClientRect();
      let parent = el.parentElement;
      while (parent && parent !== document.body) {
        const ps = getComputedStyle(parent);
        const clipsX = ps.overflowX === 'hidden' || ps.overflowX === 'clip';
        const clipsY = ps.overflowY === 'hidden' || ps.overflowY === 'clip';
        if (clipsX || clipsY) {
          const pr = parent.getBoundingClientRect();
          const cutRight = clipsX && r.right > pr.right + 4;
          const cutBottom = clipsY && r.bottom > pr.bottom + 4;
          const cutLeft = clipsX && r.left < pr.left - 4;
          if (cutRight || cutBottom || cutLeft) {
            report.clippedElements.push({
              ...describeEl(el),
              clippedBy: describeEl(parent),
              cutPx: {
                left: cutLeft ? Math.round(pr.left - r.left) : 0,
                right: cutRight ? Math.round(r.right - pr.right) : 0,
                bottom: cutBottom ? Math.round(r.bottom - pr.bottom) : 0
              }
            });
            break;
          }
        }
        parent = parent.parentElement;
      }
    });

    // 6. Ergonomia mobile: alvos pequenos e inputs < 16px (zoom iOS)
    if (isMobile) {
      document.querySelectorAll('button, a[href], [role="button"], [role="tab"]').forEach((el) => {
        if (!isVisible(el) || report.smallTapTargets.length >= 15) return;
        const r = el.getBoundingClientRect();
        if (Math.min(r.width, r.height) < 34) {
          report.smallTapTargets.push({
            ...describeEl(el),
            width: Math.round(r.width),
            height: Math.round(r.height)
          });
        }
      });

      document.querySelectorAll('input, textarea, select').forEach((el) => {
        if (!isVisible(el) || report.smallMobileInputs.length >= 12) return;
        const type = (el.getAttribute('type') || '').toLowerCase();
        if (['checkbox', 'radio', 'hidden', 'range', 'file', 'color'].includes(type)) return;
        const fs = parseFloat(getComputedStyle(el).fontSize) || 0;
        if (fs > 0 && fs < 15) {
          report.smallMobileInputs.push({
            ...describeEl(el),
            fontSizePx: Number(fs.toFixed(1))
          });
        }
      });
    }

    // 7. Controles nativos fora do padrão NEO
    document.querySelectorAll('input[type="date"], input[type="time"], input[type="datetime-local"]').forEach((el) => {
      if (!isVisible(el)) return;
      report.nativeControls.push({ ...describeEl(el), type: el.getAttribute('type') });
    });

    // 8. Imagens quebradas
    document.querySelectorAll('img').forEach((img) => {
      if (!isVisible(img)) return;
      if (!img.complete || img.naturalWidth === 0) {
        report.brokenImages.push({
          ...describeEl(img),
          src: (img.getAttribute('src') || '').slice(0, 120)
        });
      }
    });

    // 9. Vazamento de fundo claro no Modo Escuro e baixo contraste em textos
    document.querySelectorAll('section, article, div, main, aside, p, span, h1, h2, h3, label, button').forEach((el) => {
      if (!isVisible(el)) return;
      const cs = getComputedStyle(el);

      if (isDark && report.darkModeLightLeaks.length < 12) {
        const bg = parseRgb(cs.backgroundColor);
        const r = el.getBoundingClientRect();
        if (bg && bg.a >= 0.85 && luminance(bg) > 0.78 && r.width >= 140 && r.height >= 48) {
          const isVoltOrBadge = bg.r > 180 && bg.g > 210 && bg.b < 90;
          if (!isVoltOrBadge && !el.closest('[data-allow-light="true"]')) {
            report.darkModeLightLeaks.push({
              ...describeEl(el),
              backgroundColor: cs.backgroundColor,
              width: Math.round(r.width),
              height: Math.round(r.height)
            });
          }
        }
      }

      if (report.lowContrastText.length < 12) {
        const directText = Array.from(el.childNodes)
          .filter((n) => n.nodeType === 3)
          .map((n) => n.textContent.trim())
          .join('');
        if (directText.length >= 4 && !el.hasAttribute('disabled')) {
          const fg = parseRgb(cs.color);
          const bg = effectiveBg(el);
          if (fg && bg && fg.a >= 0.4) {
            const ratio = contrastRatio(fg, bg);
            const fs = parseFloat(cs.fontSize) || 14;
            const threshold = fs >= 18 ? 2.8 : 3.6;
            if (ratio < threshold) {
              report.lowContrastText.push({
                ...describeEl(el),
                contrastRatio: Number(ratio.toFixed(2)),
                threshold,
                fontSizePx: Number(fs.toFixed(1)),
                color: cs.color,
                effectiveBg: `rgb(${bg.r}, ${bg.g}, ${bg.b})`
              });
            }
          }
        }
      }
    });

    // 10. Scrollers horizontais sem máscara de blur/fade lateral (corte seco) e faixas soltas sobre o canvas --nx-bg
    document.querySelectorAll('div, nav, ul, section').forEach((el) => {
      if (!isVisible(el)) return;
      const cs = getComputedStyle(el);
      const isScrollX = (cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 8;
      if (!isScrollX) return;
      if (el.closest('table') || el.querySelector('table')) return;
      const r = el.getBoundingClientRect();
      if (r.height > 140 || r.height < 28) return;

      // Verifica se possui wrapper com data-fade-edges="true" ou overlay lateral gradient pointer-events-none
      if (report.unmaskedHorizontalScrollers.length < 12) {
        const parent = el.parentElement;
        const hasFadeAttr =
          el.getAttribute('data-fade-edges') === 'true' ||
          Boolean(el.closest('[data-fade-edges="true"]'));
        const hasGradientOverlay = Boolean(
          parent &&
            Array.from(parent.children).some((sib) => {
              if (sib === el) return false;
              const s = getComputedStyle(sib);
              return (
                s.pointerEvents === 'none' &&
                s.position === 'absolute' &&
                /gradient/i.test(s.backgroundImage || '')
              );
            })
        );
        if (!hasFadeAttr && !hasGradientOverlay) {
          report.unmaskedHorizontalScrollers.push({
            ...describeEl(el),
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            height: Math.round(r.height)
          });
        }
      }

      // Verifica se faixa horizontal compacta está jogada diretamente no fundo da página (--nx-bg) sem card
      if (r.height <= 120 && report.uncontainedFloatingStrips.length < 12) {
        let cur = el.parentElement;
        let insideCard = false;
        while (cur && cur !== document.body) {
          const s = getComputedStyle(cur);
          const bg = parseRgb(s.backgroundColor);
          const hasBorder =
            (parseFloat(s.borderTopWidth) || 0) >= 1 &&
            (parseFloat(s.borderLeftWidth) || 0) >= 1 &&
            (parseFloat(s.borderRightWidth) || 0) >= 1 &&
            (parseFloat(s.borderBottomWidth) || 0) >= 1;
          const isSurface =
            Boolean(bg && bg.a >= 0.85) &&
            (isDark ? luminance(bg) > 0.008 && luminance(bg) < 0.25 : luminance(bg) > 0.96);
          if (
            cur.classList.contains('nx-spotlight-card') ||
            cur.getAttribute('role') === 'dialog' ||
            (hasBorder && isSurface)
          ) {
            insideCard = true;
            break;
          }
          cur = cur.parentElement;
        }
        if (!insideCard) {
          report.uncontainedFloatingStrips.push({
            ...describeEl(el),
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            height: Math.round(r.height)
          });
        }
      }
    });

    // 11. Inputs/textareas/botões secundários cinzas dentro de modais brancos (modo claro)
    if (!isDark) {
      document.querySelectorAll('[role="dialog"]').forEach((dialog) => {
        if (!isVisible(dialog)) return;
        const dbg = effectiveBg(dialog);
        if (!dbg || luminance(dbg) < 0.95) return;
        dialog.querySelectorAll('input, textarea, button').forEach((ctrl) => {
          if (!isVisible(ctrl) || report.greyControlsInWhiteModals.length >= 12) return;
          if (ctrl.hasAttribute('disabled')) return;
          const type = (ctrl.getAttribute('type') || '').toLowerCase();
          if (['checkbox', 'radio', 'hidden', 'file', 'range', 'color'].includes(type)) return;
          if (ctrl.tagName === 'BUTTON') {
            const cls = typeof ctrl.className === 'string' ? ctrl.className : '';
            if (cls.includes('nx-btn-primary') || cls.includes('bg-[#0A0A0B]') || cls.includes('bg-[#D4FF00]')) return;
            // Ignora botões ghost quadrados/pequenos de ícone
            const br = ctrl.getBoundingClientRect();
            if (br.width <= 44 && br.height <= 44) return;
          }
          const bg = parseRgb(getComputedStyle(ctrl).backgroundColor);
          if (!bg || bg.a < 0.8) return;
          const isNeutralGrey =
            Math.max(bg.r, bg.g, bg.b) - Math.min(bg.r, bg.g, bg.b) <= 10 &&
            bg.r >= 230 &&
            bg.r <= 249 &&
            bg.g >= 230 &&
            bg.g <= 249 &&
            bg.b >= 230 &&
            bg.b <= 249;
          if (isNeutralGrey) {
            report.greyControlsInWhiteModals.push({
              ...describeEl(ctrl),
              backgroundColor: getComputedStyle(ctrl).backgroundColor
            });
          }
        });
      });
    }

    // 12. Checkboxes nativos fora do padrão .nx-checkbox
    document.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      if (!isVisible(cb) || report.rawBrowserCheckboxes.length >= 12) return;
      const cls = typeof cb.className === 'string' ? cb.className : '';
      if (cls.includes('nx-checkbox') || cls.includes('sr-only')) return;
      report.rawBrowserCheckboxes.push(describeEl(cb));
    });

    // 13. Campos curtos ocupando linha inteira no mobile (390px)
    if (isMobile) {
      const shortFieldRe = /\b(cep|uf|nº|n°|número|duração|horário|sku|unidade)\b/i;
      document.querySelectorAll('input[type="text"], input[type="number"], input:not([type])').forEach((inp) => {
        if (!isVisible(inp) || report.mobileGiantShortInputs.length >= 12) return;
        const label = [
          inp.getAttribute('placeholder') || '',
          inp.getAttribute('aria-label') || '',
          inp.getAttribute('name') || ''
        ].join(' ');
        if (!shortFieldRe.test(label)) return;
        const parent = inp.closest('form, [role="dialog"], .space-y-3, .space-y-4') || inp.parentElement;
        if (!parent) return;
        const ir = inp.getBoundingClientRect();
        const pr = parent.getBoundingClientRect();
        if (pr.width >= 260 && ir.width / pr.width > 0.82) {
          report.mobileGiantShortInputs.push({
            ...describeEl(inp),
            inputWidth: Math.round(ir.width),
            containerWidth: Math.round(pr.width),
            widthPct: Math.round((ir.width / pr.width) * 100)
          });
        }
      });
    }

    report.summary = {
      horizontalOverflow: report.horizontalOverflow.hasOverflow,
      emptyVoidsCount: report.emptyVoids.length,
      misalignedBarsCount: report.misalignedBars.length,
      wrappedButtonsCount: report.wrappedButtons.length,
      clippedElementsCount: report.clippedElements.length,
      smallTapTargetsCount: report.smallTapTargets.length,
      smallMobileInputsCount: report.smallMobileInputs.length,
      nativeControlsCount: report.nativeControls.length,
      brokenImagesCount: report.brokenImages.length,
      darkModeLightLeaksCount: report.darkModeLightLeaks.length,
      lowContrastTextCount: report.lowContrastText.length,
      unmaskedHorizontalScrollersCount: report.unmaskedHorizontalScrollers.length,
      greyControlsInWhiteModalsCount: report.greyControlsInWhiteModals.length,
      rawBrowserCheckboxesCount: report.rawBrowserCheckboxes.length,
      mobileGiantShortInputsCount: report.mobileGiantShortInputs.length,
      uncontainedFloatingStripsCount: report.uncontainedFloatingStrips.length
    };

    return report;
  }

  window.__neoUiUxProbe = runProbe;
  return runProbe();
})();
