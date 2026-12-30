import {
  buildAtlasIndex,
  computeCitiesFocus,
  fetchAtlasData,
  type AtlasIndex,
  type CitySummary,
  type CountrySummary,
} from './data/atlas';
import {
  applyAtlasFilters,
  buildTimelineMonths,
  DEFAULT_FILTERS,
  extractFilterOptions,
  getTripConnections,
  parseUrlState,
  searchAtlas,
  serializeUrlState,
  type AtlasFilterState,
  type FilteredAtlasView,
  type FilterOptions,
  type PlaceTypeFilter,
  type SearchResult,
} from './data/filters';
import createGlobeRenderer from './globe/GlobeRenderer';
import type {
  GlobeHandle,
  GlobeMarker,
  GlobeSelection,
  GlobeStatus,
} from './globe/types';
import { copy } from './texts';
import {
  continentLabel,
  esc,
  fmtNum,
  fmtRange,
  icon,
  renderDetailPanelHtml,
  renderFiltersHtml,
  renderSearchResultsHtml,
  renderTripsListHtml,
  type IconName,
} from './ui/panels';

type DialogKind = 'help' | 'privacy' | 'accessible' | 'dataset';
type DrawerTab = 'trips' | 'filters';

const guideItems = (
  values: readonly { title: string; description: string }[],
): string =>
  `<dl class="guide-list">${values.map((item) => `<div><dt>${item.title}</dt><dd>${item.description}</dd></div>`).join('')}</dl>`;

const cameraButton = (
  action: string,
  label: string,
  tooltip: string,
  symbol: IconName,
): string =>
  `<button class="icon-button" data-camera="${action}" aria-label="${label}" data-tooltip="${tooltip}" disabled>${icon(symbol)}</button>`;

const layerSwitch = (
  key: 'flights' | 'ground' | 'cities' | 'borders',
  label: string,
  tooltip: string,
): string =>
  `<button class="border-switch" role="switch" ${key === 'borders' ? 'data-action="borders"' : `data-layer="${key}"`} aria-label="${label}" aria-checked="true" data-tooltip="${tooltip}" disabled><span>${label}</span><span class="switch-track" aria-hidden="true"><span></span></span></button>`;

function template(): string {
  const tt = copy.tooltips;
  const acc = copy.accessibleDialog;
  const dr = copy.drawer;
  const tl = copy.timeline;
  return (
    `<a class="skip-link" href="#globo">${copy.skip}</a>` +
    `<div class="atlas-app">` +
    `<main class="explorer" id="contenido">` +
    `<h1 class="sr-only">${copy.pageTitle}</h1>` +
    `<section id="globo" class="globe-stage" role="region" aria-label="${copy.globeLabel}" aria-describedby="globe-instructions" tabindex="0" data-globe-state="loading"><div class="globe-viewport"><div class="native-globe"></div></div><div class="globe-fallback" hidden><h2>${copy.error.title}</h2><p class="error-description">${copy.error.description}</p><div class="fallback-actions"><button class="primary-button" data-action="retry">${copy.retry}</button><button class="text-button" data-dialog="accessible">${copy.accessible}</button></div></div></section>` +
    `<p class="sr-only" id="globe-instructions">${copy.globeInstructions}</p>` +
    `<div class="sr-only" role="status" aria-live="polite" data-testid="globe-status" data-state="loading">${copy.status.loading}</div><div class="sr-only" role="status" aria-live="polite" data-testid="selection-status"></div>` +
    `</main>` +
    `<header class="app-header"><div class="brand-cluster"><a class="wordmark" href="#globo" aria-label="${copy.brand}"><svg viewBox="0 0 137 28" aria-hidden="true"><use href="#atlas-wordmark"/></svg><span class="sr-only">ATLAS</span></a><span class="hairline-v" aria-hidden="true"></span><button class="stats-trigger" data-dialog="dataset" data-testid="stats-header" aria-label="${copy.dataset.title}" data-tooltip="${tt.stats}"><span class="demo-dot" aria-hidden="true"></span><span class="stats-primary">${copy.dataset.loading}</span><span class="stats-secondary"></span><span class="synthetic-badge" hidden>${copy.dataset.syntheticBadge}</span></button></div>` +
    `<div class="header-tools"><button class="icon-button search-button" data-action="toggle-search" data-testid="search-toggle" aria-label="${copy.search}" aria-expanded="false" data-tooltip="${tt.search}" disabled>${icon('search')}</button><button class="icon-button explore-button" data-action="toggle-drawer" data-testid="explore-toggle" aria-label="${copy.explore}" aria-expanded="false" data-tooltip="${tt.explore}" disabled>${icon('sliders')}<span class="filter-badge" hidden></span></button><button class="icon-button help-button" data-dialog="help" aria-label="${copy.help}" data-tooltip="${tt.help}">${icon('help')}</button></div></header>` +
    `<div class="search-panel" data-testid="search-panel" role="search" aria-label="${copy.search}" hidden><div class="search-row">${icon('search')}<input type="search" class="search-input" data-testid="search-input" placeholder="${copy.searchPlaceholder}" aria-label="${copy.search}" autocomplete="off" /><button class="icon-button search-close" data-action="close-search" aria-label="${copy.searchClose}">${icon('close')}</button></div><div class="search-dropdown" data-testid="search-results"></div></div>` +
    `<nav class="country-index" aria-label="${copy.dataset.countriesHeading}"><div class="index-list"></div><div class="choropleth-legend" aria-hidden="true"><span>${copy.dataset.legendLess}</span><span class="legend-ramp"></span><span>${copy.dataset.legendMore}</span></div></nav>` +
    `<aside class="explore-drawer" data-testid="explore-drawer" aria-label="${dr.regionLabel}" hidden><div class="drawer-head"><div class="drawer-tabs" role="tablist"><button class="drawer-tab is-active" role="tab" data-drawer-tab="trips" aria-selected="true">${dr.tripsTab}</button><button class="drawer-tab" role="tab" data-drawer-tab="filters" aria-selected="false">${dr.filtersTab}</button></div><button class="icon-button drawer-close" data-action="close-drawer" aria-label="${copy.closeDrawer}">${icon('close')}</button></div><div class="drawer-body"><section data-drawer-panel="trips"></section><section data-drawer-panel="filters" hidden></section></div></aside>` +
    `<aside class="detail-panel" data-testid="detail-panel" aria-label="${copy.detail.regionLabel}" hidden></aside>` +
    `<div class="hover-readout" data-testid="hover-readout" aria-hidden="true" hidden></div>` +
    `<div class="status-notice" data-testid="status-notice" aria-hidden="true" hidden></div>` +
    `<div class="timeline-bar" data-testid="timeline-bar" role="group" aria-label="${tl.label}" hidden><button class="icon-button timeline-play" data-action="timeline-play" data-testid="timeline-play" aria-label="${tl.play}" aria-pressed="false">${icon('play')}</button><div class="timeline-track"><div class="timeline-meta"><span class="timeline-label" data-testid="timeline-label">${tl.all}</span><span class="timeline-caption" data-testid="timeline-caption"></span><button class="timeline-reset" data-action="timeline-reset" hidden>${tl.reset}</button></div><input type="range" class="timeline-slider" data-testid="timeline-slider" min="0" max="0" value="0" step="1" aria-label="${tl.label}" /></div></div>` +
    `<div class="stage-controls" role="group" aria-label="${copy.controlsLabel}"><div class="camera-controls">${cameraButton('home', copy.home, tt.home, 'home')}<span class="hairline-v" aria-hidden="true"></span>${cameraButton('zoomOut', copy.zoomOut, tt.zoomOut, 'minus')}${cameraButton('zoomIn', copy.zoomIn, tt.zoomIn, 'plus')}${cameraButton('tilt', copy.tilt, tt.tilt, 'tilt')}<button class="icon-button" data-action="rotation" aria-label="${copy.rotation}" aria-pressed="false" data-tooltip="${tt.pauseRotation}" disabled>${icon('pause')}</button></div><span class="hairline-v controls-sep" aria-hidden="true"></span><div class="layer-controls" role="group" aria-label="${copy.layersLabel}">${layerSwitch('flights', copy.flights, tt.hideFlights)}${layerSwitch('ground', copy.ground, tt.hideGround)}${layerSwitch('cities', copy.cities, tt.hideCities)}${layerSwitch('borders', copy.borders, tt.hideBorders)}</div></div>` +
    `<footer class="app-footer"><div class="credits" aria-label="${copy.attributionsLabel}"><a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">${copy.cartographyCredit}</a><span class="credit-dot" aria-hidden="true">·</span><span>${copy.cartographyNote}</span><span class="credit-dot" aria-hidden="true">·</span><a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">${copy.citiesCredit}</a></div><span class="keyboard-hint" aria-hidden="true">${copy.keyboardHint}</span></footer>` +
    `<dialog class="info-dialog" aria-labelledby="dialog-title"><div class="dialog-content"><button class="dialog-close icon-button" data-action="close-dialog" aria-label="${copy.close}">${icon('close')}</button><h2 id="dialog-title" tabindex="-1"></h2>` +
    `<section data-panel="help" hidden><p class="dialog-intro">${copy.helpDialog.intro}</p>${guideItems(copy.helpDialog.items)}<nav class="help-links" aria-label="${copy.help}"><button class="text-button" data-dialog="privacy">${copy.privacy}${icon('arrow')}</button><button class="text-button" data-dialog="accessible">${copy.accessible}${icon('arrow')}</button></nav></section>` +
    `<section data-panel="privacy" hidden><p class="dialog-intro">${copy.privacyDialog.intro}</p>${guideItems(copy.privacyDialog.items)}<button class="text-button back-button" data-dialog="help">${copy.back}</button></section>` +
    `<section data-panel="accessible" hidden><p class="dialog-intro">${acc.intro}</p><p class="synthetic-banner" data-synthetic-banner hidden></p><dl class="accessible-summary"><div><dt>${acc.statusLabel}</dt><dd data-summary="status"></dd></div><div><dt>${acc.layersLabel}</dt><dd data-summary="layers"></dd></div><div><dt>${acc.datasetLabel}</dt><dd data-summary="dataset"></dd></div><div><dt>${acc.motionLabel}</dt><dd data-summary="motion"></dd></div></dl><div class="accessible-places" data-testid="accessible-places"><p class="muted-note">${acc.emptyPlaces}</p></div><div class="dialog-actions"><button class="primary-button" data-dialog="dataset">${acc.openSummary}</button><button class="text-button" data-dialog="help">${copy.back}</button></div></section>` +
    `<section data-panel="dataset" hidden><p class="synthetic-banner" data-dataset-notice hidden></p><dl class="dataset-kpis" data-dataset-kpis></dl><div class="demo-option"><div><strong>${copy.dataset.toggleChoropleth}</strong><p>${copy.dataset.toggleChoroplethDesc}</p></div><button class="compact-switch" role="switch" data-action="choropleth" aria-label="${copy.dataset.toggleChoropleth}" aria-checked="true" disabled><span class="switch-track" aria-hidden="true"><span></span></span></button></div><div class="demo-countries" data-dataset-countries></div></section>` +
    `</div></dialog></div><div id="control-tooltip" class="control-tooltip" role="tooltip" hidden></div>`
  );
}

export function mountAtlas(root: HTMLElement): () => void {
  root.innerHTML = template();
  const events = new AbortController();
  const query = <T extends Element>(selector: string): T => {
    const node = root.querySelector<T>(selector);
    if (!node) throw new Error(selector);
    return node;
  };
  const queryAll = <T extends Element>(selector: string) =>
    root.querySelectorAll<T>(selector);
  const on = (
    target: EventTarget,
    type: string,
    handler: EventListener,
    capture = false,
  ): void => {
    target.addEventListener(type, handler, { signal: events.signal, capture });
  };
  const setText = (node: Element, value: string): void => {
    if (node.textContent !== value) node.textContent = value;
  };

  const appShell = query<HTMLElement>('.atlas-app');
  const stage = query<HTMLElement>('.globe-stage');
  const host = query<HTMLDivElement>('.native-globe');
  const statusNode = query<HTMLElement>('[data-testid="globe-status"]');
  const selectionNode = query<HTMLElement>('[data-testid="selection-status"]');
  const hoverReadout = query<HTMLElement>('[data-testid="hover-readout"]');
  const statusNotice = query<HTMLElement>('[data-testid="status-notice"]');
  const statsPrimary = query<HTMLElement>('.stats-primary');
  const statsSecondary = query<HTMLElement>('.stats-secondary');
  const syntheticBadge = query<HTMLElement>('.synthetic-badge');
  const searchToggle = query<HTMLButtonElement>(
    '[data-testid="search-toggle"]',
  );
  const searchPanel = query<HTMLElement>('[data-testid="search-panel"]');
  const searchInput = query<HTMLInputElement>('[data-testid="search-input"]');
  const searchDropdown = query<HTMLElement>('[data-testid="search-results"]');
  const exploreToggle = query<HTMLButtonElement>(
    '[data-testid="explore-toggle"]',
  );
  const filterBadge = query<HTMLElement>('.filter-badge');
  const exploreDrawer = query<HTMLElement>('[data-testid="explore-drawer"]');
  const drawerTabs = queryAll<HTMLButtonElement>('[data-drawer-tab]');
  const tripsPanel = query<HTMLElement>('[data-drawer-panel="trips"]');
  const filtersPanel = query<HTMLElement>('[data-drawer-panel="filters"]');
  const indexList = query<HTMLElement>('.index-list');
  const detailPanel = query<HTMLElement>('[data-testid="detail-panel"]');
  const countryIndex = query<HTMLElement>('.country-index');
  const timelineBar = query<HTMLElement>('[data-testid="timeline-bar"]');
  const timelinePlayBtn = query<HTMLButtonElement>(
    '[data-testid="timeline-play"]',
  );
  const timelineSlider = query<HTMLInputElement>(
    '[data-testid="timeline-slider"]',
  );
  const timelineLabel = query<HTMLElement>('[data-testid="timeline-label"]');
  const timelineCaption = query<HTMLElement>(
    '[data-testid="timeline-caption"]',
  );
  const timelineResetBtn = query<HTMLButtonElement>(
    '[data-action="timeline-reset"]',
  );
  const fallback = query<HTMLElement>('.globe-fallback');
  const errorDescription = query<HTMLElement>('.error-description');
  const rotationButton = query<HTMLButtonElement>('[data-action="rotation"]');
  const bordersButton = query<HTMLButtonElement>('[data-action="borders"]');
  const flightsButton = query<HTMLButtonElement>('[data-layer="flights"]');
  const groundButton = query<HTMLButtonElement>('[data-layer="ground"]');
  const citiesButton = query<HTMLButtonElement>('[data-layer="cities"]');
  const choroplethButton = query<HTMLButtonElement>(
    '[data-action="choropleth"]',
  );
  const tooltip = query<HTMLDivElement>('#control-tooltip');
  const dialog = query<HTMLDialogElement>('.info-dialog');
  const dialogTitle = query<HTMLHeadingElement>('#dialog-title');
  const panels = queryAll<HTMLElement>('[data-panel]');
  const datasetKpis = query<HTMLElement>('[data-dataset-kpis]');
  const datasetNotice = query<HTMLElement>('[data-dataset-notice]');
  const datasetCountries = query<HTMLElement>('[data-dataset-countries]');
  const accessibleBanner = query<HTMLElement>('[data-synthetic-banner]');
  const accessiblePlaces = query<HTMLElement>(
    '[data-testid="accessible-places"]',
  );
  const summaries = {
    status: query<HTMLElement>('[data-summary="status"]'),
    layers: query<HTMLElement>('[data-summary="layers"]'),
    dataset: query<HTMLElement>('[data-summary="dataset"]'),
    motion: query<HTMLElement>('[data-summary="motion"]'),
  };
  const motionPreference = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  );

  let reducedMotion = motionPreference.matches;
  let autoRotate = !reducedMotion;
  let bordersVisible = true;
  let choroplethVisible = true;
  let flightsVisible = true;
  let groundVisible = true;
  let citiesVisible = true;
  let atlasIndex: AtlasIndex | null = null;
  let filterOptions: FilterOptions | null = null;
  let timelineMonths: string[] = [];
  let filters: AtlasFilterState = { ...DEFAULT_FILTERS };
  let filteredView: FilteredAtlasView | null = null;
  let selection: GlobeSelection = null;
  let tourStopIndex = 0;
  let tourTimer: number | undefined;
  let timelineTimer: number | undefined;
  let copyTimer: number | undefined;
  let linkCopied = false;
  let drawerOpen = false;
  let drawerTab: DrawerTab = 'trips';
  let searchOpen = false;
  let searchResults: SearchResult[] = [];
  let searchActiveIndex = -1;
  let hoveredCountry: string | null = null;
  let hoveredMarker: GlobeMarker | null = null;
  let activeDialog: DialogKind | null = null;
  let returnFocus: HTMLElement | null = null;
  let renderer: GlobeHandle | null = null;
  let status: GlobeStatus = { state: 'loading' };
  let dataError: string | null = null;
  let generation = 0;
  let disposed = false;
  let tooltipTarget: HTMLButtonElement | null = null;
  let hideTimer: number | undefined;
  let lastTouchFocus = false;

  const clearHideTimer = (): void => {
    window.clearTimeout(hideTimer);
    hideTimer = undefined;
  };
  const stopTimelinePlay = (): void => {
    if (timelineTimer === undefined) return;
    window.clearInterval(timelineTimer);
    timelineTimer = undefined;
    timelinePlayBtn.setAttribute('aria-pressed', 'false');
    timelinePlayBtn.setAttribute('aria-label', copy.timeline.play);
    timelinePlayBtn.innerHTML = icon('play');
  };
  const stopTourPlay = (rerender = true): void => {
    if (tourTimer === undefined) return;
    window.clearInterval(tourTimer);
    tourTimer = undefined;
    if (rerender) renderDetailPanel();
  };
  const syncUrlState = (): void => {
    if (!atlasIndex) return;
    const lastMonth = timelineMonths[timelineMonths.length - 1] ?? null;
    const qs = serializeUrlState(selection, filters, lastMonth);
    const next = `${window.location.pathname}${qs}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.replaceState(null, '', next);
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
    const activeAdm0 =
      selection?.kind === 'country'
        ? selection.code
        : selection?.kind === 'city'
          ? (atlasIndex?.citiesById.get(selection.id)?.adm0 ?? null)
          : selection?.kind === 'trip'
            ? (selection.countries[0] ?? null)
            : null;
    for (const button of queryAll<HTMLButtonElement>('[data-index-country]')) {
      const code = button.dataset.indexCountry ?? '';
      button.classList.toggle('is-active', code === activeAdm0);
      button.classList.toggle('is-hovered', code === hoveredCountry);
    }
    if (hoveredMarker) {
      const extra =
        hoveredMarker.kind === 'cluster'
          ? `${hoveredMarker.count} ${copy.dataset.citiesUnit}`
          : `${fmtNum(hoveredMarker.days)} ${copy.dataset.daysUnit}`;
      setText(hoverReadout, `${hoveredMarker.label} · ${extra}`);
      hoverReadout.hidden = false;
    } else if (hoveredCountry && filteredView && choroplethVisible) {
      const c = filteredView.countries.find((x) => x.adm0 === hoveredCountry);
      if (c && atlasIndex) {
        const badge = atlasIndex.data.synthetic
          ? ` · ${copy.dataset.syntheticBadge}`
          : '';
        setText(
          hoverReadout,
          `${c.nameEs} · ${fmtNum(c.days)} ${copy.dataset.daysUnit}${badge}`,
        );
        hoverReadout.hidden = false;
      } else hoverReadout.hidden = true;
    } else {
      hoverReadout.hidden = true;
    }
  };

  const renderDetailPanel = (): void => {
    if (!selection || !atlasIndex) {
      detailPanel.hidden = true;
      detailPanel.removeAttribute('data-detail-kind');
      detailPanel.removeAttribute('data-detail-id');
      detailPanel.replaceChildren();
      return;
    }
    const html = renderDetailPanelHtml(
      selection,
      atlasIndex,
      tourStopIndex,
      tourTimer !== undefined,
      linkCopied,
    );
    if (!html) {
      detailPanel.hidden = true;
      return;
    }
    detailPanel.dataset.detailKind = selection.kind;
    detailPanel.dataset.detailId =
      selection.kind === 'country' ? selection.code : selection.id;
    detailPanel.innerHTML = html;
    detailPanel.hidden = false;
  };

  const renderDrawerContent = (): void => {
    if (!atlasIndex || !filterOptions || !filteredView) return;
    const activeTripId = selection?.kind === 'trip' ? selection.id : null;
    tripsPanel.innerHTML = renderTripsListHtml(
      filteredView,
      atlasIndex.data.synthetic,
      activeTripId,
    );
    filtersPanel.innerHTML = renderFiltersHtml(
      filters,
      filterOptions,
      filteredView,
    );
  };

  const syncTimelineUi = (): void => {
    if (timelineMonths.length === 0) {
      timelineBar.hidden = true;
      return;
    }
    const lastIdx = timelineMonths.length - 1;
    const activeIdx = filters.untilMonth
      ? Math.max(0, timelineMonths.indexOf(filters.untilMonth))
      : lastIdx;
    timelineSlider.max = String(lastIdx);
    timelineSlider.value = String(activeIdx);
    const isFull = activeIdx === lastIdx;
    setText(
      timelineLabel,
      isFull
        ? copy.timeline.all
        : `${copy.timeline.until} ${timelineMonths[activeIdx]!}`,
    );
    timelineResetBtn.hidden = isFull;
    if (isFull) setText(timelineCaption, '');
    timelineBar.hidden = false;
  };

  const pushDataToRenderer = (): void => {
    if (!renderer || !filteredView) return;
    renderer.setCountries(filteredView.countryEntries);
    renderer.setCountryStyles(filteredView.countryStyles);
    renderer.setDemoVisible(choroplethVisible);
    renderer.setCities(filteredView.cities);
    renderer.setFlights(filteredView.flights);
    renderer.setGroundLegs(filteredView.groundLegs);
    renderer.setFlightsVisible(flightsVisible);
    renderer.setGroundVisible(groundVisible);
    renderer.setCitiesVisible(citiesVisible);
    renderer.setSelection(selection);
  };

  const applyFiltersAndRender = (syncUrl = true): void => {
    if (!atlasIndex) return;
    filteredView = applyAtlasFilters(atlasIndex, filters);
    const s = filteredView;
    const cUnit =
      s.countries.length === 1
        ? copy.dataset.countryUnit
        : copy.dataset.countriesUnit;
    const ciUnit =
      s.cities.length === 1 ? copy.dataset.cityUnit : copy.dataset.citiesUnit;
    const tUnit =
      s.trips.length === 1 ? copy.dataset.tripUnit : copy.dataset.tripsUnit;
    setText(
      statsPrimary,
      `${fmtNum(s.countries.length)} ${cUnit} · ${fmtNum(s.cities.length)} ${ciUnit}`,
    );
    setText(statsSecondary, `${fmtNum(s.trips.length)} ${tUnit}`);
    filterBadge.hidden = s.activeFilterCount === 0;
    setText(
      filterBadge,
      s.activeFilterCount > 0 ? String(s.activeFilterCount) : '',
    );

    indexList.innerHTML = s.countries
      .map(
        (c) =>
          `<button class="index-item" data-index-country="${esc(c.adm0)}"><span class="index-code">${esc(c.iso2)}</span><span class="index-name">${esc(c.nameEs)}</span><span class="index-days">${fmtNum(c.days)}d</span></button>`,
      )
      .join('');

    if (selection) {
      const cur = selection;
      const valid =
        (cur.kind === 'country' &&
          s.countries.some((c) => c.adm0 === cur.code)) ||
        (cur.kind === 'city' && s.cities.some((c) => c.id === cur.id)) ||
        (cur.kind === 'trip' && s.trips.some((t) => t.id === cur.id));
      if (!valid) {
        stopTourPlay(false);
        selection = null;
        setText(selectionNode, '');
      }
    }

    syncTimelineUi();
    renderDrawerContent();
    renderDetailPanel();
    pushDataToRenderer();
    updateControls();
    if (syncUrl) syncUrlState();
  };

  const renderDatasetUi = (): void => {
    if (!atlasIndex) return;
    const { data } = atlasIndex;
    const s = data.summary;
    syntheticBadge.hidden = !data.synthetic;
    const noticeText =
      data.notice ?? (data.synthetic ? copy.dataset.syntheticNotice : '');
    datasetNotice.hidden = !noticeText;
    setText(datasetNotice, noticeText);
    accessibleBanner.hidden = !noticeText;
    setText(accessibleBanner, noticeText);
    setText(
      summaries.dataset,
      data.synthetic
        ? `${copy.dataset.syntheticBadge} · ${fmtNum(s.countriesCount)} ${copy.dataset.countriesUnit}`
        : `${fmtNum(s.countriesCount)} ${copy.dataset.countriesUnit}`,
    );

    const rangeText =
      s.dateRange.start && s.dateRange.end
        ? fmtRange(s.dateRange.start, s.dateRange.end)
        : '—';
    datasetKpis.innerHTML =
      `<div><dt>${copy.dataset.countriesUnit}</dt><dd>${fmtNum(s.countriesCount)}</dd></div>` +
      `<div><dt>${copy.dataset.citiesUnit}</dt><dd>${fmtNum(s.citiesCount)}</dd></div>` +
      `<div><dt>${copy.dataset.tripsUnit}</dt><dd>${fmtNum(s.tripsCount)}</dd></div>` +
      `<div><dt>${copy.dataset.flightsUnit}</dt><dd>${fmtNum(s.flightsCount)}</dd></div>` +
      `<div><dt>${copy.dataset.daysUnit}</dt><dd>${fmtNum(s.totalDays)}</dd></div>` +
      `<div><dt>${copy.dataset.rangeLabel}</dt><dd>${esc(rangeText)}</dd></div>` +
      `<div><dt>${copy.dataset.distanceLabel}</dt><dd>${fmtNum(s.flightDistanceKm)} km</dd></div>` +
      `<div><dt>${copy.dataset.groundDistanceLabel}</dt><dd>${fmtNum(s.groundDistanceKm)} km</dd></div>`;

    datasetCountries.innerHTML = data.countries
      .map(
        (c) =>
          `<button class="country-button" data-country="${esc(c.adm0)}" aria-label="${copy.dataset.jumpPrefix} ${esc(c.nameEs)}"><span><strong>${esc(c.nameEs)}</strong><small>${esc(continentLabel(c.continent))} · ${fmtNum(c.days)} ${copy.dataset.daysUnit}</small></span>${icon('arrow')}</button>`,
      )
      .join('');

    accessiblePlaces.innerHTML =
      `<h3>${copy.accessibleDialog.placesHeading}</h3>` +
      data.countries
        .map((c) => {
          const cities = atlasIndex!.citiesByAdm0.get(c.adm0) ?? [];
          return `<div class="acc-country"><button class="acc-country-btn" data-country="${esc(c.adm0)}"><strong>${esc(c.nameEs)}</strong><span>${fmtNum(c.days)} ${copy.dataset.daysUnit} · ${esc(fmtRange(c.firstDate, c.lastDate))}</span></button><ul class="acc-city-list">${cities
            .map(
              (city) =>
                `<li><button class="acc-city-btn" data-city="${esc(city.id)}"><span>${esc(city.name)}${city.isBase ? ` (${copy.dataset.baseBadge})` : ''}</span><small>${fmtNum(city.days)} d</small></button></li>`,
            )
            .join('')}</ul></div>`;
        })
        .join('');
  };

  const updateControls = (): void => {
    const tt = copy.tooltips;
    const acc = copy.accessibleDialog;
    const ready = status.state === 'ready';
    const hasData = atlasIndex !== null;
    for (const button of queryAll<HTMLButtonElement>(
      '[data-camera],[data-index-country],[data-action="borders"]',
    )) {
      button.disabled = !ready;
    }
    for (const btn of [flightsButton, groundButton, citiesButton]) {
      btn.disabled = !ready || !hasData;
    }
    searchToggle.disabled = !hasData;
    exploreToggle.disabled = !hasData;
    choroplethButton.disabled = !ready || !hasData;
    rotationButton.disabled = !ready || reducedMotion;
    const rotating = autoRotate && ready && !reducedMotion;
    rotationButton.setAttribute('aria-pressed', String(rotating));
    rotationButton.dataset.tooltip = reducedMotion
      ? copy.reducedMotion
      : rotating
        ? tt.pauseRotation
        : tt.playRotation;
    rotationButton.innerHTML = icon(rotating ? 'pause' : 'rotate');
    bordersButton.setAttribute('aria-checked', String(bordersVisible));
    bordersButton.dataset.tooltip = bordersVisible
      ? tt.hideBorders
      : tt.showBorders;
    flightsButton.setAttribute('aria-checked', String(flightsVisible));
    flightsButton.dataset.tooltip = flightsVisible
      ? tt.hideFlights
      : tt.showFlights;
    groundButton.setAttribute('aria-checked', String(groundVisible));
    groundButton.dataset.tooltip = groundVisible
      ? tt.hideGround
      : tt.showGround;
    citiesButton.setAttribute('aria-checked', String(citiesVisible));
    citiesButton.dataset.tooltip = citiesVisible
      ? tt.hideCities
      : tt.showCities;
    choroplethButton.setAttribute('aria-checked', String(choroplethVisible));
    const activeLayers = [
      flightsVisible ? copy.flights : null,
      groundVisible ? copy.ground : null,
      citiesVisible ? copy.cities : null,
      bordersVisible ? copy.borders : null,
    ].filter(Boolean);
    setText(summaries.layers, activeLayers.join(', ') || '—');
    setText(summaries.motion, rotating ? acc.motionActive : acc.motionPaused);
    syncIndexState();
    if (tooltipTarget) showTooltip(tooltipTarget);
  };

  const updateStatus = (next: GlobeStatus): void => {
    status = next;
    stage.dataset.globeState = next.state;
    statusNode.dataset.state = next.state;
    const noticeMsg =
      next.state === 'ready' ? (next.message ?? dataError) : null;
    setText(statusNode, noticeMsg ?? copy.status[next.state]);
    setText(summaries.status, copy.status[next.state]);
    statusNotice.hidden = !noticeMsg;
    setText(statusNotice, noticeMsg ?? '');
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
  const toggleRotation = (): void => {
    autoRotate = !autoRotate;
    renderer?.setAutoRotate(autoRotate);
    updateControls();
  };
  const toggleLayer = (key: 'borders' | 'flights' | 'ground' | 'cities') => {
    stopRotation();
    if (key === 'borders') {
      bordersVisible = !bordersVisible;
      renderer?.setBordersVisible(bordersVisible);
    } else if (key === 'flights') {
      flightsVisible = !flightsVisible;
      renderer?.setFlightsVisible(flightsVisible);
    } else if (key === 'ground') {
      groundVisible = !groundVisible;
      renderer?.setGroundVisible(groundVisible);
    } else {
      citiesVisible = !citiesVisible;
      renderer?.setCitiesVisible(citiesVisible);
    }
    updateControls();
  };

  const setDrawerOpen = (next: boolean, tab?: DrawerTab): void => {
    if (tab) drawerTab = tab;
    drawerOpen = next;
    exploreDrawer.hidden = !drawerOpen;
    exploreToggle.setAttribute('aria-expanded', String(drawerOpen));
    appShell.classList.toggle('has-drawer', drawerOpen);
    for (const btn of drawerTabs) {
      const isActive = btn.dataset.drawerTab === drawerTab;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
    tripsPanel.hidden = drawerTab !== 'trips';
    filtersPanel.hidden = drawerTab !== 'filters';
    if (drawerOpen) {
      hideTooltip();
      setSearchOpen(false);
      renderDrawerContent();
    }
  };

  const renderSearch = (): void => {
    if (!atlasIndex) return;
    searchResults = searchAtlas(searchInput.value, atlasIndex);
    searchActiveIndex = searchResults.length > 0 ? 0 : -1;
    searchDropdown.innerHTML = searchInput.value.trim()
      ? renderSearchResultsHtml(searchResults)
      : '';
    syncSearchActive();
  };
  const syncSearchActive = (): void => {
    const items =
      searchDropdown.querySelectorAll<HTMLButtonElement>('.search-item');
    items.forEach((btn, idx) =>
      btn.classList.toggle('is-active', idx === searchActiveIndex),
    );
  };
  const setSearchOpen = (next: boolean, restore = false): void => {
    searchOpen = next;
    searchPanel.hidden = !next;
    searchToggle.setAttribute('aria-expanded', String(next));
    if (next) {
      hideTooltip();
      searchInput.focus({ preventScroll: true });
      searchInput.select();
      renderSearch();
    } else if (restore) {
      searchToggle.focus({ preventScroll: true });
    }
  };

  const titles: Record<DialogKind, string> = {
    help: copy.helpDialog.title,
    privacy: copy.privacyDialog.title,
    accessible: copy.accessibleDialog.title,
    dataset: copy.dataset.title,
  };
  const openDialog = (kind: DialogKind, trigger?: HTMLElement): void => {
    hideTooltip();
    stopRotation();
    stopTimelinePlay();
    if (!dialog.open)
      returnFocus =
        trigger ??
        (document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null);
    activeDialog = kind;
    setText(dialogTitle, titles[kind]);
    dialog.classList.toggle('demo-dialog', kind === 'dataset');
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
  const clearSelection = (syncUrl = true): void => {
    stopTourPlay(false);
    if (!selection) return;
    selection = null;
    tourStopIndex = 0;
    renderer?.setSelection(null);
    setText(selectionNode, '');
    renderDetailPanel();
    renderDrawerContent();
    syncIndexState();
    if (syncUrl) syncUrlState();
  };
  const selectCountry = (
    adm0: string,
    focusStage = true,
    syncUrl = true,
  ): void => {
    if (!atlasIndex) return;
    const country: CountrySummary | undefined =
      atlasIndex.countriesByAdm0.get(adm0);
    if (!country) return;
    stopTourPlay(false);
    if (!choroplethVisible) {
      choroplethVisible = true;
      renderer?.setDemoVisible(true);
    }
    selection = { kind: 'country', code: country.adm0 };
    if (dialog.open) closeDialog(false);
    stopRotation();
    const focus = atlasIndex.focusByAdm0.get(country.adm0);
    if (renderer && status.state === 'ready' && focus) {
      renderer.goTo(focus.longitude, focus.latitude, undefined, focus.span);
      renderer.setSelection(selection);
    }
    if (focusStage && status.state === 'ready')
      stage.focus({ preventScroll: true });
    setText(
      selectionNode,
      `${country.nameEs}. ${fmtNum(country.days)} ${copy.dataset.daysUnit}.`,
    );
    renderDetailPanel();
    renderDrawerContent();
    updateControls();
    if (syncUrl) syncUrlState();
  };
  const selectCity = (
    cityId: string,
    focusStage = true,
    syncUrl = true,
  ): void => {
    if (!atlasIndex) return;
    const city: CitySummary | undefined = atlasIndex.citiesById.get(cityId);
    if (!city) return;
    stopTourPlay(false);
    selection = { kind: 'city', id: city.id };
    if (dialog.open) closeDialog(false);
    stopRotation();
    if (renderer && status.state === 'ready') {
      renderer.goTo(city.lng, city.lat, 0.46);
      renderer.setSelection(selection);
    }
    if (focusStage && status.state === 'ready')
      stage.focus({ preventScroll: true });
    setText(
      selectionNode,
      `${city.name}. ${fmtNum(city.days)} ${copy.dataset.daysUnit}.`,
    );
    renderDetailPanel();
    renderDrawerContent();
    updateControls();
    if (syncUrl) syncUrlState();
  };
  const focusTripStop = (
    tripId: string,
    nextIdx: number,
    syncUrl = false,
  ): void => {
    if (!atlasIndex) return;
    const trip = atlasIndex.data.trips.find((t) => t.id === tripId);
    if (!trip || trip.stops.length === 0) return;
    const clamped =
      ((nextIdx % trip.stops.length) + trip.stops.length) % trip.stops.length;
    tourStopIndex = clamped;
    const stop = trip.stops[clamped]!;
    const city = atlasIndex.citiesById.get(stop.cityId);
    const conn = getTripConnections(trip, atlasIndex);
    selection = {
      kind: 'trip',
      id: trip.id,
      cityIds: trip.stops.map((s) => s.cityId),
      countries: trip.countries,
      flightIds: conn.flights.map((f) => f.id),
      groundIds: conn.groundLegs.map((g) => g.id),
      activeCityId: stop.cityId,
    };
    if (renderer && status.state === 'ready') {
      if (city) renderer.goTo(city.lng, city.lat, 0.46);
      renderer.setSelection(selection);
    }
    setText(selectionNode, `${trip.title}: ${stop.cityName}.`);
    renderDetailPanel();
    if (syncUrl) syncUrlState();
  };
  const selectTrip = (
    tripId: string,
    stopIdx: number | null = null,
    syncUrl = true,
  ): void => {
    if (!atlasIndex) return;
    const trip = atlasIndex.data.trips.find((t) => t.id === tripId);
    if (!trip) return;
    stopTourPlay(false);
    stopTimelinePlay();
    stopRotation();
    if (dialog.open) closeDialog(false);
    if (drawerOpen && window.innerWidth <= 720) setDrawerOpen(false);
    const conn = getTripConnections(trip, atlasIndex);
    tourStopIndex = stopIdx ?? 0;
    const activeStop = trip.stops[tourStopIndex];
    selection = {
      kind: 'trip',
      id: trip.id,
      cityIds: trip.stops.map((s) => s.cityId),
      countries: trip.countries,
      flightIds: conn.flights.map((f) => f.id),
      groundIds: conn.groundLegs.map((g) => g.id),
      activeCityId: activeStop?.cityId ?? null,
    };
    const tripCities = trip.stops
      .map((s) => atlasIndex!.citiesById.get(s.cityId))
      .filter((c): c is CitySummary => Boolean(c));
    if (renderer && status.state === 'ready') {
      if (stopIdx !== null && activeStop) {
        const city = atlasIndex.citiesById.get(activeStop.cityId);
        if (city) renderer.goTo(city.lng, city.lat, 0.46);
      } else {
        const focus = computeCitiesFocus(tripCities);
        renderer.goTo(focus.longitude, focus.latitude, undefined, focus.span);
      }
      renderer.setSelection(selection);
    }
    setText(
      selectionNode,
      `${trip.title}. ${fmtNum(trip.days)} ${copy.dataset.daysUnit}.`,
    );
    renderDetailPanel();
    renderDrawerContent();
    updateControls();
    if (syncUrl) syncUrlState();
  };
  const toggleTourPlay = (): void => {
    if (!selection || selection.kind !== 'trip' || !atlasIndex) return;
    if (tourTimer !== undefined) {
      stopTourPlay();
      return;
    }
    const tripId = selection.id;
    const trip = atlasIndex.data.trips.find((t) => t.id === tripId);
    if (!trip || trip.stops.length <= 1) return;
    stopRotation();
    if (tourStopIndex >= trip.stops.length - 1) focusTripStop(tripId, 0);
    tourTimer = window.setInterval(() => {
      if (disposed || document.hidden || selection?.kind !== 'trip') {
        stopTourPlay();
        return;
      }
      const next = tourStopIndex + 1;
      if (next >= trip.stops.length) {
        stopTourPlay();
        return;
      }
      focusTripStop(tripId, next);
    }, 2_200);
    renderDetailPanel();
  };
  const setTimelineIndex = (idx: number, flyToTrip = false): void => {
    if (!atlasIndex || timelineMonths.length === 0) return;
    const lastIdx = timelineMonths.length - 1;
    const clamped = Math.max(0, Math.min(lastIdx, idx));
    const month = timelineMonths[clamped]!;
    filters = {
      ...filters,
      untilMonth: clamped === lastIdx ? null : month,
    };
    const startingTrip = atlasIndex.data.trips.find(
      (t) => t.startDate === month,
    );
    if (startingTrip) {
      setText(timelineCaption, startingTrip.title);
      if (flyToTrip && renderer && status.state === 'ready') {
        const stopCities = startingTrip.stops
          .map((s) => atlasIndex!.citiesById.get(s.cityId))
          .filter((c): c is CitySummary => Boolean(c));
        if (stopCities.length > 0) {
          const focus = computeCitiesFocus(stopCities);
          renderer.goTo(focus.longitude, focus.latitude, undefined, focus.span);
        }
      }
    } else if (clamped === lastIdx) {
      setText(timelineCaption, '');
    }
    applyFiltersAndRender(true);
  };
  const toggleTimelinePlay = (): void => {
    if (!atlasIndex || timelineMonths.length <= 1) return;
    if (timelineTimer !== undefined) {
      stopTimelinePlay();
      return;
    }
    stopRotation();
    stopTourPlay(false);
    const lastIdx = timelineMonths.length - 1;
    let currentIdx = filters.untilMonth
      ? Math.max(0, timelineMonths.indexOf(filters.untilMonth))
      : lastIdx;
    if (currentIdx >= lastIdx) currentIdx = 0;
    setTimelineIndex(currentIdx, true);
    timelinePlayBtn.setAttribute('aria-pressed', 'true');
    timelinePlayBtn.setAttribute('aria-label', copy.timeline.pause);
    timelinePlayBtn.innerHTML = icon('pause');
    timelineTimer = window.setInterval(() => {
      if (disposed || document.hidden) {
        stopTimelinePlay();
        return;
      }
      currentIdx += 1;
      if (currentIdx >= timelineMonths.length) {
        stopTimelinePlay();
        return;
      }
      setTimelineIndex(currentIdx, true);
      if (currentIdx === lastIdx) stopTimelinePlay();
    }, 650);
  };
  const applyUrlState = (search: string): void => {
    if (!atlasIndex) return;
    const parsed = parseUrlState(search, atlasIndex, timelineMonths);
    filters = parsed.filters;
    selection = null;
    applyFiltersAndRender(false);
    if (parsed.trip) selectTrip(parsed.trip, null, false);
    else if (parsed.city) selectCity(parsed.city, false, false);
    else if (parsed.country) selectCountry(parsed.country, false, false);
  };
  const chooseSearchResult = (item: SearchResult): void => {
    setSearchOpen(false);
    if (item.kind === 'country') selectCountry(item.id, false);
    else if (item.kind === 'city') selectCity(item.id, false);
    else selectTrip(item.id);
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
        countries: filteredView?.countryEntries ?? [],
        autoRotate,
        bordersVisible,
        demoVisible: choroplethVisible,
        flightsVisible,
        groundVisible,
        citiesVisible,
        reducedMotion,
        onInteraction: () => {
          stopRotation();
          stopTimelinePlay();
          stopTourPlay();
        },
        onStatus: (next: GlobeStatus) => {
          if (!disposed && ownGeneration === generation) updateStatus(next);
        },
        onHoverCountry: (code: string | null) => {
          if (disposed || ownGeneration !== generation) return;
          hoveredCountry = code;
          syncIndexState();
        },
        onHoverMarker: (marker: GlobeMarker | null) => {
          if (disposed || ownGeneration !== generation) return;
          hoveredMarker = marker;
          syncIndexState();
        },
        onSelectCountry: (code: string | null) => {
          if (disposed || ownGeneration !== generation) return;
          if (code) selectCountry(code, false);
          else clearSelection();
        },
        onSelectMarker: (marker: GlobeMarker | null) => {
          if (disposed || ownGeneration !== generation || !marker) return;
          if (marker.kind === 'cluster') {
            stopRotation();
            renderer?.goTo(
              marker.lng,
              marker.lat,
              undefined,
              Math.max(4, marker.spanDeg * 0.7),
            );
            setText(
              selectionNode,
              `${copy.dataset.clusterExpand}: ${marker.label}.`,
            );
          } else {
            selectCity(marker.id, false);
          }
        },
      });
      pushDataToRenderer();
    } catch {
      updateStatus({ state: 'error' });
    }
  };

  const arrows: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -2,
    ArrowDown: 2,
  };
  on(root, 'click', (event) => {
    if (lastTouchFocus)
      queueMicrotask(() => {
        lastTouchFocus = false;
      });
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
      kind === 'dataset'
    ) {
      openDialog(kind, button);
      return;
    }
    const sKind = button.dataset.searchKind;
    const sId = button.dataset.searchId;
    if ((sKind === 'country' || sKind === 'city' || sKind === 'trip') && sId) {
      chooseSearchResult({ kind: sKind, id: sId, title: '', subtitle: '' });
      return;
    }
    const tab = button.dataset.drawerTab;
    if (tab === 'trips' || tab === 'filters') {
      setDrawerOpen(true, tab);
      return;
    }
    if ('filterYear' in button.dataset) {
      stopTimelinePlay();
      filters = { ...filters, year: button.dataset.filterYear || null };
      applyFiltersAndRender(true);
      return;
    }
    if ('filterContinent' in button.dataset) {
      filters = {
        ...filters,
        continent: button.dataset.filterContinent || null,
      };
      applyFiltersAndRender(true);
      return;
    }
    if ('filterMode' in button.dataset) {
      filters = { ...filters, mode: button.dataset.filterMode || null };
      applyFiltersAndRender(true);
      return;
    }
    if (button.dataset.filterPlace) {
      filters = {
        ...filters,
        placeType: button.dataset.filterPlace as PlaceTypeFilter,
      };
      applyFiltersAndRender(true);
      return;
    }
    const tripId = button.dataset.trip;
    if (tripId) {
      selectTrip(tripId);
      return;
    }
    const tourStop = button.dataset.tourStop;
    if (tourStop !== undefined && selection?.kind === 'trip') {
      stopTourPlay(false);
      focusTripStop(selection.id, Number(tourStop));
      return;
    }
    const tourAction = button.dataset.tour;
    if (tourAction && selection?.kind === 'trip') {
      if (tourAction === 'prev') {
        stopTourPlay(false);
        focusTripStop(selection.id, tourStopIndex - 1);
      } else if (tourAction === 'next') {
        stopTourPlay(false);
        focusTripStop(selection.id, tourStopIndex + 1);
      } else if (tourAction === 'play') {
        toggleTourPlay();
      }
      return;
    }
    const cityId = button.dataset.city;
    if (cityId) {
      selectCity(cityId, false);
      return;
    }
    const countryCode = button.dataset.country ?? button.dataset.indexCountry;
    if (countryCode) {
      selectCountry(countryCode, Boolean(button.dataset.country));
      return;
    }
    const layer = button.dataset.layer;
    if (layer === 'flights' || layer === 'ground' || layer === 'cities') {
      toggleLayer(layer);
      return;
    }
    const action = button.dataset.action;
    if (action === 'close-dialog') closeDialog();
    else if (action === 'close-detail') clearSelection();
    else if (action === 'toggle-drawer') setDrawerOpen(!drawerOpen);
    else if (action === 'close-drawer') setDrawerOpen(false);
    else if (action === 'toggle-search') setSearchOpen(!searchOpen, searchOpen);
    else if (action === 'close-search') setSearchOpen(false, true);
    else if (action === 'reset-filters') {
      stopTimelinePlay();
      filters = { ...DEFAULT_FILTERS };
      applyFiltersAndRender(true);
    } else if (action === 'timeline-play') toggleTimelinePlay();
    else if (action === 'timeline-reset') {
      stopTimelinePlay();
      filters = { ...filters, untilMonth: null };
      setText(timelineCaption, '');
      applyFiltersAndRender(true);
    } else if (action === 'copy-link') {
      void navigator.clipboard?.writeText(window.location.href).catch(() => {});
      linkCopied = true;
      renderDetailPanel();
      window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(() => {
        linkCopied = false;
        renderDetailPanel();
      }, 1_800);
    } else if (action === 'retry') initializeGlobe();
    else if (action === 'rotation') toggleRotation();
    else if (action === 'borders') toggleLayer('borders');
    else if (action === 'choropleth') {
      choroplethVisible = !choroplethVisible;
      if (!choroplethVisible && selection?.kind === 'country') clearSelection();
      renderer?.setDemoVisible(choroplethVisible);
      updateControls();
    } else if (renderer) {
      const command = button.dataset.camera;
      if (
        command === 'home' ||
        command === 'zoomIn' ||
        command === 'zoomOut' ||
        command === 'tilt'
      ) {
        if (command === 'home') clearSelection();
        stopRotation();
        renderer[command]();
        syncIndexState();
      }
    }
  });
  on(timelineSlider, 'input', () => {
    stopTimelinePlay();
    setTimelineIndex(Number(timelineSlider.value), false);
  });
  on(searchInput, 'input', renderSearch);
  on(searchInput, 'keydown', ((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setSearchOpen(false, true);
    } else if (event.key === 'ArrowDown' && searchResults.length > 0) {
      event.preventDefault();
      searchActiveIndex = (searchActiveIndex + 1) % searchResults.length;
      syncSearchActive();
    } else if (event.key === 'ArrowUp' && searchResults.length > 0) {
      event.preventDefault();
      searchActiveIndex =
        (searchActiveIndex - 1 + searchResults.length) % searchResults.length;
      syncSearchActive();
    } else if (event.key === 'Enter' && searchActiveIndex >= 0) {
      const item = searchResults[searchActiveIndex];
      if (item) {
        event.preventDefault();
        chooseSearchResult(item);
      }
    }
  }) as EventListener);
  on(document, 'keydown', ((event: KeyboardEvent) => {
    if (
      event.key !== '/' ||
      activeDialog !== null ||
      !atlasIndex ||
      (event.target instanceof Element &&
        event.target.closest('input,textarea,select,[contenteditable="true"]'))
    )
      return;
    event.preventDefault();
    setSearchOpen(true);
  }) as EventListener);
  on(stage, 'keydown', ((event: KeyboardEvent) => {
    if (activeDialog !== null || status.state !== 'ready' || !renderer) return;
    if (
      event.target instanceof Element &&
      event.target.closest(
        'a,button,input,textarea,select,[contenteditable="true"]',
      )
    )
      return;
    const key = event.key;
    if (key === 'Escape') {
      if (searchOpen) {
        event.preventDefault();
        setSearchOpen(false, true);
      } else if (tooltip.hidden && selection) {
        event.preventDefault();
        clearSelection();
      } else if (drawerOpen) {
        event.preventDefault();
        setDrawerOpen(false);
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
      if (!reducedMotion) toggleRotation();
      return;
    }
    if (key === 'f' || key === 'F') {
      event.preventDefault();
      toggleLayer('borders');
      return;
    }
    if (key === 'v' || key === 'V') {
      event.preventDefault();
      toggleLayer('flights');
      return;
    }
    if (key === 'g' || key === 'G') {
      event.preventDefault();
      toggleLayer('ground');
      return;
    }
    if (key === 'c' || key === 'C') {
      event.preventDefault();
      toggleLayer('cities');
      return;
    }
    if (key === 't' || key === 'T') {
      event.preventDefault();
      stopRotation();
      renderer.tilt();
      return;
    }
    const dir = arrows[key];
    const isZoomIn = key === '+' || key === '=';
    const isZoomOut = key === '-' || key === '−' || key === '_';
    if (key !== 'Home' && !isZoomIn && !isZoomOut && !dir) return;
    event.preventDefault();
    stopRotation();
    if (key === 'Home') {
      clearSelection();
      renderer.home();
    } else if (isZoomIn) renderer.zoomIn();
    else if (isZoomOut) renderer.zoomOut();
    else renderer.rotate(dir!);
  }) as EventListener);
  on(
    root,
    'pointerdown',
    ((event: PointerEvent) => {
      lastTouchFocus = event.pointerType === 'touch';
      if (
        lastTouchFocus ||
        (event.target instanceof Node && stage.contains(event.target))
      )
        hideTooltip();
    }) as EventListener,
    true,
  );
  on(root, 'pointerover', ((event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('button[data-tooltip]')
        : null;
    if (button) showTooltip(button);
  }) as EventListener);
  on(root, 'pointerout', ((event: PointerEvent) => {
    if (!tooltipTarget) return;
    const next = event.relatedTarget;
    if (
      next instanceof Node &&
      (tooltipTarget.contains(next) || tooltip.contains(next))
    )
      return;
    scheduleTooltipHide();
  }) as EventListener);
  on(root, 'focusin', (event) => {
    if (
      !lastTouchFocus &&
      event.target instanceof HTMLButtonElement &&
      event.target.dataset.tooltip
    )
      showTooltip(event.target);
  });
  on(root, 'focusout', hideTooltip);
  on(root, 'keydown', ((event: KeyboardEvent) => {
    lastTouchFocus = false;
    if (event.key === 'Escape' && activeDialog === null) {
      if (searchOpen) {
        event.preventDefault();
        setSearchOpen(false, true);
      } else if (!tooltip.hidden) {
        event.preventDefault();
        hideTooltip();
      } else if (selection) {
        event.preventDefault();
        clearSelection();
      } else if (drawerOpen) {
        event.preventDefault();
        setDrawerOpen(false);
      }
    }
  }) as EventListener);
  const setIndexHover = (code: string | null): void => {
    if (code !== null && (!choroplethVisible || status.state !== 'ready'))
      return;
    renderer?.setHoveredCountry(code);
  };
  const leaveIndex = (event: FocusEvent | PointerEvent): void => {
    const next = event.relatedTarget;
    if (next instanceof Node && countryIndex.contains(next)) return;
    setIndexHover(null);
  };
  on(countryIndex, 'pointerover', ((event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('[data-index-country]')
        : null;
    if (button && !button.disabled)
      setIndexHover(button.dataset.indexCountry ?? null);
  }) as EventListener);
  on(countryIndex, 'pointerout', leaveIndex as EventListener);
  on(countryIndex, 'focusin', (event) => {
    const button =
      event.target instanceof HTMLButtonElement ? event.target : null;
    if (button?.dataset.indexCountry && !button.disabled)
      setIndexHover(button.dataset.indexCountry);
  });
  on(countryIndex, 'focusout', leaveIndex as EventListener);
  on(tooltip, 'pointerenter', clearHideTimer);
  on(tooltip, 'pointerleave', scheduleTooltipHide);
  on(dialog, 'click', (event) => {
    if (event.target === dialog) closeDialog();
  });
  on(dialog, 'cancel', (event) => {
    event.preventDefault();
    closeDialog();
  });
  on(motionPreference, 'change', ((event: MediaQueryListEvent) => {
    reducedMotion = event.matches;
    if (reducedMotion) stopRotation();
    renderer?.setReducedMotion(reducedMotion);
    updateControls();
  }) as EventListener);
  on(document, 'visibilitychange', () => {
    if (document.hidden) {
      stopTimelinePlay();
      stopTourPlay();
    }
  });
  on(window, 'popstate', () => applyUrlState(window.location.search));
  on(window, 'resize', positionTooltip);

  updateStatus(status);
  initializeGlobe();
  void fetchAtlasData(events.signal).then(
    (data) => {
      if (disposed || events.signal.aborted) return;
      atlasIndex = buildAtlasIndex(data);
      filterOptions = extractFilterOptions(atlasIndex);
      const { start, end } = data.summary.dateRange;
      timelineMonths = start && end ? buildTimelineMonths(start, end) : [];
      dataError = null;
      renderDatasetUi();
      applyUrlState(window.location.search);
      updateStatus(status);
    },
    () => {
      if (disposed || events.signal.aborted) return;
      dataError = copy.errors.dataLoad;
      setText(statsPrimary, copy.dataset.title);
      updateStatus(status);
    },
  );

  return () => {
    if (disposed) return;
    disposed = true;
    generation += 1;
    events.abort();
    clearHideTimer();
    stopTimelinePlay();
    stopTourPlay(false);
    window.clearTimeout(copyTimer);
    renderer?.destroy();
    renderer = null;
    if (dialog.open) dialog.close();
    root.replaceChildren();
  };
}
