import createGlobeRenderer from './globe/GlobeRenderer';
import type { GlobeHandle, GlobeStatus } from './globe/types';
import { copy } from './texts';

type DialogKind = 'help' | 'privacy' | 'accessible' | 'demo';
type IconName =
  | 'home'
  | 'plus'
  | 'minus'
  | 'tilt'
  | 'rotate'
  | 'pause'
  | 'help'
  | 'close'
  | 'arrow';
const icon = (name: IconName): string =>
  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escape = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ] ?? character,
  );
const items = (
  values: readonly { title: string; description: string }[],
): string =>
  `<dl class="guide-list">${values.map((item) => `<div><dt>${escape(item.title)}</dt><dd>${escape(item.description)}</dd></div>`).join('')}</dl>`;
const cameraButton = (
  action: string,
  label: string,
  tooltip: string,
  symbol: IconName,
): string =>
  `<button class="icon-button" data-camera="${action}" aria-label="${escape(label)}" data-tooltip="${escape(tooltip)}" disabled>${icon(symbol)}</button>`;

function template(): string {
  const dialogCountries = copy.demo.countries
    .map(
      (country) =>
        `<button class="country-button" data-country="${escape(country.code)}" aria-label="${escape(`${copy.demo.jumpPrefix} ${country.name}`)}" disabled><span><strong>${escape(country.name)}</strong><small>${escape(country.region)}</small></span>${icon('arrow')}</button>`,
    )
    .join('');
  const indexCountries = copy.demo.countries
    .map(
      (country) =>
        `<button class="index-item" data-index-country="${escape(country.code)}" disabled><span class="index-code">${escape(country.code)}</span><span>${escape(country.name)}</span></button>`,
    )
    .join('');
  return (
    `<a class="skip-link" href="#globo">${escape(copy.skip)}</a>` +
    `<div class="atlas-app">` +
    `<main class="explorer" id="contenido">` +
    `<h1 class="sr-only">${escape(copy.pageTitle)}</h1>` +
    `<section id="globo" class="globe-stage" role="region" aria-label="${escape(copy.globeLabel)}" aria-describedby="globe-instructions" tabindex="0" data-globe-state="loading"><div class="globe-viewport"><div class="native-globe"></div></div><div class="globe-fallback" hidden><h2>${escape(copy.error.title)}</h2><p class="error-description">${escape(copy.error.description)}</p><div class="fallback-actions"><button class="primary-button" data-action="retry">${escape(copy.retry)}</button><button class="text-button" data-dialog="accessible">${escape(copy.accessible)}</button></div></div></section>` +
    `<p class="sr-only" id="globe-instructions">${escape(copy.globeInstructions)}</p>` +
    `<div class="sr-only" role="status" aria-live="polite" data-testid="globe-status" data-state="loading">${escape(copy.status.loading)}</div><div class="sr-only" role="status" aria-live="polite" data-testid="selection-status"></div>` +
    `</main>` +
    `<header class="app-header"><div class="brand-cluster"><a class="wordmark" href="#globo" aria-label="${escape(copy.brand)}"><svg viewBox="0 0 137 28" aria-hidden="true"><use href="#atlas-wordmark"/></svg><span class="sr-only">ATLAS</span></a><span class="hairline-v" aria-hidden="true"></span><button class="demo-trigger" data-dialog="demo" aria-label="${escape(copy.demoTrigger)}" data-tooltip="${escape(copy.tooltips.demo)}"><span class="demo-dot" aria-hidden="true"></span><span>${escape(copy.demo.count)}</span><span class="demo-note">${escape(copy.demo.badge)}</span></button></div><div class="header-tools"><button class="icon-button help-button" data-dialog="help" aria-label="${escape(copy.help)}" data-tooltip="${escape(copy.tooltips.help)}">${icon('help')}</button></div></header>` +
    `<nav class="country-index" aria-label="${escape(copy.demo.title)}">${indexCountries}</nav>` +
    `<div class="hover-readout" data-testid="hover-readout" aria-hidden="true" hidden></div>` +
    `<div class="status-notice" data-testid="status-notice" aria-hidden="true" hidden></div>` +
    `<div class="stage-controls" role="group" aria-label="${escape(copy.controlsLabel)}"><div class="camera-controls">${cameraButton('home', copy.home, copy.tooltips.home, 'home')}<span class="hairline-v" aria-hidden="true"></span>${cameraButton('zoomOut', copy.zoomOut, copy.tooltips.zoomOut, 'minus')}${cameraButton('zoomIn', copy.zoomIn, copy.tooltips.zoomIn, 'plus')}${cameraButton('tilt', copy.tilt, copy.tooltips.tilt, 'tilt')}<button class="icon-button" data-action="rotation" aria-label="${escape(copy.rotation)}" aria-pressed="false" data-tooltip="${escape(copy.tooltips.pauseRotation)}" disabled>${icon('pause')}</button></div><span class="hairline-v controls-sep" aria-hidden="true"></span><button class="border-switch" role="switch" data-action="borders" aria-label="${escape(copy.borders)}" aria-checked="true" data-tooltip="${escape(copy.tooltips.hideBorders)}" disabled><span>${escape(copy.borders)}</span><span class="switch-track" aria-hidden="true"><span></span></span></button></div>` +
    `<footer class="app-footer"><div class="credits" aria-label="${escape(copy.attributionsLabel)}"><a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">${escape(copy.cartographyCredit)}</a><span class="credit-dot" aria-hidden="true">·</span><span>${escape(copy.cartographyNote)}</span></div><span class="keyboard-hint" aria-hidden="true">${escape(copy.keyboardHint)}</span></footer>` +
    `<dialog class="info-dialog" aria-labelledby="dialog-title"><div class="dialog-content"><button class="dialog-close icon-button" data-action="close-dialog" aria-label="${escape(copy.close)}">${icon('close')}</button><h2 id="dialog-title" tabindex="-1"></h2>` +
    `<section data-panel="help" hidden><p class="dialog-intro">${escape(copy.helpDialog.intro)}</p>${items(copy.helpDialog.items)}<nav class="help-links" aria-label="${escape(copy.help)}"><button class="text-button" data-dialog="privacy">${escape(copy.privacy)}${icon('arrow')}</button><button class="text-button" data-dialog="accessible">${escape(copy.accessible)}${icon('arrow')}</button></nav></section>` +
    `<section data-panel="privacy" hidden><p class="dialog-intro">${escape(copy.privacyDialog.intro)}</p>${items(copy.privacyDialog.items)}<button class="text-button back-button" data-dialog="help">${escape(copy.back)}</button></section>` +
    `<section data-panel="accessible" hidden><p class="dialog-intro">${escape(copy.accessibleDialog.intro)}</p><dl class="accessible-summary"><div><dt>${escape(copy.accessibleDialog.statusLabel)}</dt><dd data-summary="status"></dd></div><div><dt>${escape(copy.accessibleDialog.bordersLabel)}</dt><dd data-summary="borders"></dd></div><div><dt>${escape(copy.accessibleDialog.demoLabel)}</dt><dd data-summary="demo"></dd></div><div><dt>${escape(copy.accessibleDialog.motionLabel)}</dt><dd data-summary="motion"></dd></div></dl><button class="primary-button" data-dialog="demo">${escape(copy.accessibleDialog.openDemo)}</button><button class="text-button back-button" data-dialog="help">${escape(copy.back)}</button></section>` +
    `<section data-panel="demo" hidden><p class="dialog-intro">${escape(copy.demo.intro)}</p><div class="demo-countries">${dialogCountries}</div><div class="demo-option"><div><strong>${escape(copy.demo.toggle)}</strong><p>${escape(copy.demo.toggleDescription)}</p></div><button class="compact-switch" role="switch" data-action="demo" aria-label="${escape(copy.demo.toggle)}" aria-checked="true" disabled><span class="switch-track" aria-hidden="true"><span></span></span></button></div></section>` +
    `</div></dialog></div><div id="control-tooltip" class="control-tooltip" role="tooltip" hidden></div>`
  );
}

export function mountAtlas(root: HTMLElement): () => void {
  root.innerHTML = template();
  const events = new AbortController();
  const query = <T extends Element>(selector: string): T => {
    const node = root.querySelector<T>(selector);
    if (!node) throw new Error(`Elemento ausente: ${selector}`);
    return node;
  };
  const setText = (node: Element, value: string): void => {
    if (node.textContent !== value) node.textContent = value;
  };
  const stage = query<HTMLElement>('.globe-stage');
  const host = query<HTMLDivElement>('.native-globe');
  const statusNode = query<HTMLElement>('[data-testid="globe-status"]');
  const selectionNode = query<HTMLElement>('[data-testid="selection-status"]');
  const hoverReadout = query<HTMLElement>('[data-testid="hover-readout"]');
  const statusNotice = query<HTMLElement>('[data-testid="status-notice"]');
  const countryIndex = query<HTMLElement>('.country-index');
  const fallback = query<HTMLElement>('.globe-fallback');
  const errorDescription = query<HTMLElement>('.error-description');
  const cameraButtons =
    root.querySelectorAll<HTMLButtonElement>('[data-camera]');
  const countryButtons =
    root.querySelectorAll<HTMLButtonElement>('[data-country]');
  const indexButtons = root.querySelectorAll<HTMLButtonElement>(
    '[data-index-country]',
  );
  const rotationButton = query<HTMLButtonElement>('[data-action="rotation"]');
  const bordersButton = query<HTMLButtonElement>('[data-action="borders"]');
  const demoButton = query<HTMLButtonElement>('[data-action="demo"]');
  const tooltip = query<HTMLDivElement>('#control-tooltip');
  const dialog = query<HTMLDialogElement>('.info-dialog');
  const dialogTitle = query<HTMLHeadingElement>('#dialog-title');
  const panels = root.querySelectorAll<HTMLElement>('[data-panel]');
  const summaries = {
    status: query<HTMLElement>('[data-summary="status"]'),
    borders: query<HTMLElement>('[data-summary="borders"]'),
    demo: query<HTMLElement>('[data-summary="demo"]'),
    motion: query<HTMLElement>('[data-summary="motion"]'),
  };
  const motionPreference = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  );
  let reducedMotion = motionPreference.matches;
  let autoRotate = !reducedMotion;
  let bordersVisible = true;
  let demoVisible = true;
  let activeCountry: string | null = null;
  let hoveredCountry: string | null = null;
  let activeDialog: DialogKind | null = null;
  let returnFocus: HTMLElement | null = null;
  let renderer: GlobeHandle | null = null;
  let status: GlobeStatus = { state: 'loading' };
  let generation = 0;
  let disposed = false;
  let tooltipTarget: HTMLButtonElement | null = null;
  let hideTimer: number | undefined;
  let lastTouchFocus = false;

  const clearHideTimer = (): void => {
    window.clearTimeout(hideTimer);
    hideTimer = undefined;
  };
  const positionTooltip = (): void => {
    if (!tooltipTarget || tooltip.hidden) return;
    const box = tooltipTarget.getBoundingClientRect();
    const x = Math.min(
      window.innerWidth - tooltip.offsetWidth - 8,
      Math.max(8, box.left + (box.width - tooltip.offsetWidth) / 2),
    );
    let y =
      box.top < window.innerHeight / 2
        ? box.bottom + 8
        : box.top - tooltip.offsetHeight - 8;
    y = Math.min(window.innerHeight - tooltip.offsetHeight - 8, Math.max(8, y));
    tooltip.style.left = `${Math.round(x)}px`;
    tooltip.style.top = `${Math.round(y)}px`;
  };
  const hideTooltip = (): void => {
    clearHideTimer();
    tooltipTarget?.removeAttribute('aria-describedby');
    tooltipTarget = null;
    tooltip.hidden = true;
  };
  const showTooltip = (button: HTMLButtonElement): void => {
    if (activeDialog !== null || !button.dataset.tooltip) return;
    clearHideTimer();
    if (tooltipTarget !== button)
      tooltipTarget?.removeAttribute('aria-describedby');
    tooltipTarget = button;
    setText(tooltip, button.dataset.tooltip);
    tooltip.hidden = false;
    button.setAttribute('aria-describedby', tooltip.id);
    positionTooltip();
  };
  const scheduleTooltipHide = (): void => {
    clearHideTimer();
    hideTimer = window.setTimeout(() => {
      if (document.activeElement !== tooltipTarget) hideTooltip();
    }, 120);
  };
  const syncIndexState = (): void => {
    for (const button of indexButtons) {
      const code = button.dataset.indexCountry ?? '';
      button.classList.toggle('is-active', code === activeCountry);
      button.classList.toggle('is-hovered', code === hoveredCountry);
    }
    const shown = hoveredCountry
      ? copy.demo.countries.find((item) => item.code === hoveredCountry)
      : undefined;
    if (shown && demoVisible) {
      setText(
        hoverReadout,
        `${shown.name} · ${shown.region} · ${copy.demo.badge}`,
      );
      hoverReadout.hidden = false;
    } else {
      hoverReadout.hidden = true;
    }
  };
  const updateControls = (): void => {
    const ready = status.state === 'ready';
    for (const button of cameraButtons) button.disabled = !ready;
    for (const button of countryButtons) button.disabled = !ready;
    for (const button of indexButtons) button.disabled = !ready;
    rotationButton.disabled = !ready || reducedMotion;
    const rotating = autoRotate && ready && !reducedMotion;
    rotationButton.setAttribute('aria-pressed', String(rotating));
    rotationButton.dataset.tooltip = reducedMotion
      ? copy.reducedMotion
      : rotating
        ? copy.tooltips.pauseRotation
        : copy.tooltips.playRotation;
    rotationButton.innerHTML = icon(rotating ? 'pause' : 'rotate');
    bordersButton.disabled = !ready;
    bordersButton.setAttribute('aria-checked', String(bordersVisible));
    bordersButton.dataset.tooltip = bordersVisible
      ? copy.tooltips.hideBorders
      : copy.tooltips.showBorders;
    demoButton.disabled = !ready;
    demoButton.setAttribute('aria-checked', String(demoVisible));
    setText(
      summaries.borders,
      bordersVisible
        ? copy.accessibleDialog.bordersVisible
        : copy.accessibleDialog.bordersHidden,
    );
    setText(
      summaries.demo,
      demoVisible
        ? copy.accessibleDialog.demoVisible
        : copy.accessibleDialog.demoHidden,
    );
    setText(
      summaries.motion,
      rotating
        ? copy.accessibleDialog.motionActive
        : copy.accessibleDialog.motionPaused,
    );
    syncIndexState();
    if (tooltipTarget) showTooltip(tooltipTarget);
  };
  const updateStatus = (next: GlobeStatus): void => {
    status = next;
    stage.dataset.globeState = next.state;
    statusNode.dataset.state = next.state;
    const showNotice = next.state === 'ready' && Boolean(next.message);
    setText(statusNode, showNotice ? next.message! : copy.status[next.state]);
    setText(summaries.status, copy.status[next.state]);
    statusNotice.hidden = !showNotice;
    setText(statusNotice, showNotice ? next.message! : '');
    fallback.hidden = next.state !== 'error';
    setText(errorDescription, next.message ?? copy.error.description);
    updateControls();
  };
  const stopRotation = (): void => {
    if (!autoRotate) return;
    autoRotate = false;
    renderer?.setAutoRotate(false);
    updateControls();
  };
  const openDialog = (kind: DialogKind, trigger?: HTMLElement): void => {
    hideTooltip();
    stopRotation();
    if (!dialog.open)
      returnFocus =
        trigger ??
        (document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null);
    activeDialog = kind;
    const title =
      kind === 'help'
        ? copy.helpDialog.title
        : kind === 'privacy'
          ? copy.privacyDialog.title
          : kind === 'accessible'
            ? copy.accessibleDialog.title
            : copy.demo.title;
    setText(dialogTitle, title);
    dialog.classList.toggle('demo-dialog', kind === 'demo');
    for (const panel of panels) panel.hidden = panel.dataset.panel !== kind;
    if (!dialog.open) dialog.showModal();
    else dialogTitle.focus();
  };
  const closeDialog = (restoreFocus = true): void => {
    activeDialog = null;
    dialog.close();
    if (restoreFocus) returnFocus?.focus({ preventScroll: true });
    returnFocus = null;
  };
  const clearSelection = (): void => {
    if (!activeCountry) return;
    activeCountry = null;
    setText(selectionNode, '');
    syncIndexState();
  };
  const selectCountry = (code: string, focusStage = true): void => {
    const country = copy.demo.countries.find((item) => item.code === code);
    if (!country || !renderer || status.state !== 'ready') return;
    if (!demoVisible) {
      demoVisible = true;
      renderer.setDemoVisible(true);
      updateControls();
    }
    activeCountry = country.code;
    if (dialog.open) closeDialog(false);
    if (focusStage) stage.focus({ preventScroll: true });
    stopRotation();
    renderer.goTo(country.longitude, country.latitude, undefined, country.span);
    setText(selectionNode, `${country.name}. ${copy.demo.selected}.`);
    syncIndexState();
  };
  const initializeGlobe = (): void => {
    if (disposed) return;
    const ownGeneration = ++generation;
    renderer?.destroy();
    renderer = null;
    host.replaceChildren();
    updateStatus({ state: 'loading' });
    try {
      renderer = createGlobeRenderer(host, {
        autoRotate,
        bordersVisible,
        demoVisible,
        reducedMotion,
        onInteraction: stopRotation,
        onStatus: (next: GlobeStatus) => {
          if (!disposed && ownGeneration === generation) updateStatus(next);
        },
        onHoverCountry: (code: string | null) => {
          if (disposed || ownGeneration !== generation) return;
          hoveredCountry = code;
          syncIndexState();
        },
        onSelectCountry: (code: string | null) => {
          if (disposed || ownGeneration !== generation) return;
          if (code) selectCountry(code, false);
          else clearSelection();
        },
      });
    } catch {
      updateStatus({ state: 'error' });
    }
  };

  root.addEventListener(
    'click',
    (event) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>('button')
          : null;
      if (!button || button.disabled) return;
      const kind = button.dataset.dialog;
      if (
        kind === 'help' ||
        kind === 'privacy' ||
        kind === 'accessible' ||
        kind === 'demo'
      ) {
        openDialog(kind, button);
        return;
      }
      const countryCode = button.dataset.country ?? button.dataset.indexCountry;
      if (countryCode) {
        selectCountry(countryCode, Boolean(button.dataset.country));
        return;
      }
      const action = button.dataset.action;
      if (action === 'close-dialog') closeDialog();
      else if (action === 'retry') initializeGlobe();
      else if (action === 'rotation') {
        autoRotate = !autoRotate;
        renderer?.setAutoRotate(autoRotate);
        updateControls();
      } else if (action === 'borders') {
        stopRotation();
        bordersVisible = !bordersVisible;
        renderer?.setBordersVisible(bordersVisible);
        updateControls();
      } else if (action === 'demo') {
        demoVisible = !demoVisible;
        if (!demoVisible) activeCountry = null;
        renderer?.setDemoVisible(demoVisible);
        updateControls();
      } else if (renderer) {
        const command = button.dataset.camera;
        if (
          command === 'home' ||
          command === 'zoomIn' ||
          command === 'zoomOut' ||
          command === 'tilt'
        ) {
          if (command === 'home') activeCountry = null;
          stopRotation();
          renderer[command]();
          syncIndexState();
        }
      }
    },
    { signal: events.signal },
  );
  stage.addEventListener(
    'pointerdown',
    () => {
      hideTooltip();
    },
    { signal: events.signal },
  );
  stage.addEventListener(
    'keydown',
    (event) => {
      if (activeDialog !== null || status.state !== 'ready' || !renderer)
        return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          'a,button,input,textarea,select,[contenteditable="true"]',
        )
      )
        return;
      const key = event.key;
      if (key === 'Escape') {
        if (tooltip.hidden && activeCountry) {
          event.preventDefault();
          clearSelection();
        }
        return;
      }
      if (key === '?') {
        event.preventDefault();
        openDialog('help', stage);
        return;
      }
      if (key === ' ') {
        event.preventDefault();
        if (!reducedMotion) {
          autoRotate = !autoRotate;
          renderer.setAutoRotate(autoRotate);
          updateControls();
        }
        return;
      }
      if (key === 'f' || key === 'F') {
        event.preventDefault();
        stopRotation();
        bordersVisible = !bordersVisible;
        renderer.setBordersVisible(bordersVisible);
        updateControls();
        return;
      }
      if (key === 't' || key === 'T') {
        event.preventDefault();
        stopRotation();
        renderer.tilt();
        return;
      }
      if (
        ![
          'ArrowLeft',
          'ArrowRight',
          'ArrowUp',
          'ArrowDown',
          '+',
          '=',
          '-',
          '−',
          '_',
          'Home',
        ].includes(key)
      )
        return;
      event.preventDefault();
      stopRotation();
      if (key === 'Home') {
        clearSelection();
        renderer.home();
      } else if (key === '+' || key === '=') renderer.zoomIn();
      else if (key === '-' || key === '−' || key === '_') renderer.zoomOut();
      else
        renderer.rotate(
          key === 'ArrowLeft'
            ? -1
            : key === 'ArrowRight'
              ? 1
              : key === 'ArrowUp'
                ? -2
                : 2,
        );
    },
    { signal: events.signal },
  );
  root.addEventListener(
    'pointerdown',
    (event) => {
      lastTouchFocus = event.pointerType === 'touch';
      if (lastTouchFocus) hideTooltip();
    },
    { capture: true, signal: events.signal },
  );
  root.addEventListener(
    'click',
    () => {
      if (lastTouchFocus)
        queueMicrotask(() => {
          lastTouchFocus = false;
        });
    },
    { signal: events.signal },
  );
  root.addEventListener(
    'pointerover',
    (event) => {
      if (event.pointerType !== 'mouse') return;
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>('button[data-tooltip]')
          : null;
      if (button) showTooltip(button);
    },
    { signal: events.signal },
  );
  root.addEventListener(
    'pointerout',
    (event) => {
      if (!tooltipTarget) return;
      const next = event.relatedTarget;
      if (
        next instanceof Node &&
        (tooltipTarget.contains(next) || tooltip.contains(next))
      )
        return;
      scheduleTooltipHide();
    },
    { signal: events.signal },
  );
  root.addEventListener(
    'focusin',
    (event) => {
      if (
        !lastTouchFocus &&
        event.target instanceof HTMLButtonElement &&
        event.target.dataset.tooltip
      )
        showTooltip(event.target);
    },
    { signal: events.signal },
  );
  root.addEventListener('focusout', () => hideTooltip(), {
    signal: events.signal,
  });
  root.addEventListener(
    'keydown',
    (event) => {
      lastTouchFocus = false;
      if (event.key === 'Escape' && !tooltip.hidden && activeDialog === null) {
        event.preventDefault();
        hideTooltip();
      }
    },
    { signal: events.signal },
  );
  const setIndexHover = (code: string | null): void => {
    if (code !== null && (!demoVisible || status.state !== 'ready')) return;
    renderer?.setHoveredCountry(code);
  };
  countryIndex.addEventListener(
    'pointerover',
    (event) => {
      if (event.pointerType !== 'mouse') return;
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>('[data-index-country]')
          : null;
      if (button && !button.disabled)
        setIndexHover(button.dataset.indexCountry ?? null);
    },
    { signal: events.signal },
  );
  countryIndex.addEventListener(
    'pointerout',
    (event) => {
      const next = event.relatedTarget;
      if (next instanceof Node && countryIndex.contains(next)) return;
      setIndexHover(null);
    },
    { signal: events.signal },
  );
  countryIndex.addEventListener(
    'focusin',
    (event) => {
      const button =
        event.target instanceof HTMLButtonElement ? event.target : null;
      if (button?.dataset.indexCountry && !button.disabled)
        setIndexHover(button.dataset.indexCountry);
    },
    { signal: events.signal },
  );
  countryIndex.addEventListener(
    'focusout',
    (event) => {
      const next = event.relatedTarget;
      if (next instanceof Node && countryIndex.contains(next)) return;
      setIndexHover(null);
    },
    { signal: events.signal },
  );
  tooltip.addEventListener('pointerenter', clearHideTimer, {
    signal: events.signal,
  });
  tooltip.addEventListener('pointerleave', scheduleTooltipHide, {
    signal: events.signal,
  });
  dialog.addEventListener(
    'click',
    (event) => {
      if (event.target === dialog) closeDialog();
    },
    { signal: events.signal },
  );
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault();
      closeDialog();
    },
    { signal: events.signal },
  );
  motionPreference.addEventListener(
    'change',
    (event) => {
      reducedMotion = event.matches;
      if (reducedMotion) stopRotation();
      renderer?.setReducedMotion(reducedMotion);
      updateControls();
    },
    { signal: events.signal },
  );
  window.addEventListener('resize', positionTooltip, { signal: events.signal });
  updateStatus(status);
  initializeGlobe();
  return () => {
    if (disposed) return;
    disposed = true;
    generation += 1;
    events.abort();
    clearHideTimer();
    renderer?.destroy();
    renderer = null;
    if (dialog.open) dialog.close();
    root.replaceChildren();
  };
}
