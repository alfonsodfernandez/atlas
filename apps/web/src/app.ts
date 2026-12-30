import {
  buildAtlasIndex,
  fetchAtlasData,
  type AtlasIndex,
  type CitySummary,
  type CountrySummary,
  type FlightLeg,
  type GroundLeg,
  type TripSummary,
} from './data/atlas';
import createGlobeRenderer from './globe/GlobeRenderer';
import type {
  GlobeHandle,
  GlobeMarker,
  GlobeSelection,
  GlobeStatus,
} from './globe/types';
import { copy } from './texts';

type DialogKind = 'help' | 'privacy' | 'accessible' | 'dataset';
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

const ESC_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => ESC_MAP[ch] ?? ch);

const icon = (name: IconName): string =>
  `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const fmtNum = (n: number): string => n.toLocaleString('es-ES');
const fmtRange = (first: string, last: string): string =>
  first === last ? first : `${first} – ${last}`;
const modeLabel = (mode: string): string =>
  (copy.modes as Record<string, string>)[mode] ?? copy.modes.other;
const continentLabel = (code: string): string =>
  (copy.continents as Record<string, string>)[code] ?? code;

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
  return (
    `<a class="skip-link" href="#globo">${copy.skip}</a>` +
    `<div class="atlas-app">` +
    `<main class="explorer" id="contenido">` +
    `<h1 class="sr-only">${copy.pageTitle}</h1>` +
    `<section id="globo" class="globe-stage" role="region" aria-label="${copy.globeLabel}" aria-describedby="globe-instructions" tabindex="0" data-globe-state="loading"><div class="globe-viewport"><div class="native-globe"></div></div><div class="globe-fallback" hidden><h2>${copy.error.title}</h2><p class="error-description">${copy.error.description}</p><div class="fallback-actions"><button class="primary-button" data-action="retry">${copy.retry}</button><button class="text-button" data-dialog="accessible">${copy.accessible}</button></div></div></section>` +
    `<p class="sr-only" id="globe-instructions">${copy.globeInstructions}</p>` +
    `<div class="sr-only" role="status" aria-live="polite" data-testid="globe-status" data-state="loading">${copy.status.loading}</div><div class="sr-only" role="status" aria-live="polite" data-testid="selection-status"></div>` +
    `</main>` +
    `<header class="app-header"><div class="brand-cluster"><a class="wordmark" href="#globo" aria-label="${copy.brand}"><svg viewBox="0 0 137 28" aria-hidden="true"><use href="#atlas-wordmark"/></svg><span class="sr-only">ATLAS</span></a><span class="hairline-v" aria-hidden="true"></span><button class="stats-trigger" data-dialog="dataset" data-testid="stats-header" aria-label="${copy.dataset.title}" data-tooltip="${tt.stats}"><span class="demo-dot" aria-hidden="true"></span><span class="stats-primary">${copy.dataset.loading}</span><span class="stats-secondary"></span><span class="synthetic-badge" hidden>${copy.dataset.syntheticBadge}</span></button></div><div class="header-tools"><button class="icon-button help-button" data-dialog="help" aria-label="${copy.help}" data-tooltip="${tt.help}">${icon('help')}</button></div></header>` +
    `<nav class="country-index" aria-label="${copy.dataset.countriesHeading}"><div class="index-list"></div><div class="choropleth-legend" aria-hidden="true"><span>${copy.dataset.legendLess}</span><span class="legend-ramp"></span><span>${copy.dataset.legendMore}</span></div></nav>` +
    `<aside class="detail-panel" data-testid="detail-panel" aria-label="${copy.detail.regionLabel}" hidden></aside>` +
    `<div class="hover-readout" data-testid="hover-readout" aria-hidden="true" hidden></div>` +
    `<div class="status-notice" data-testid="status-notice" aria-hidden="true" hidden></div>` +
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

function renderTripCard(trip: TripSummary): string {
  const modes = trip.modes.map(modeLabel).join(' · ');
  return `<li class="trip-card"><div class="trip-head"><strong>${esc(trip.title)}</strong><span>${fmtNum(trip.days)} ${copy.dataset.daysUnit}</span></div><div class="trip-meta">${esc(fmtRange(trip.startDate, trip.endDate))}${modes ? ` · ${esc(modes)}` : ''} · ${fmtNum(trip.distanceKm)} km</div></li>`;
}

function renderFlightItem(fl: FlightLeg, currentCityId: string): string {
  const outbound = fl.fromCityId === currentCityId;
  const route =
    fl.fromIata && fl.toIata
      ? `${fl.fromIata} → ${fl.toIata}`
      : outbound
        ? (fl.toAdm0 ?? '—')
        : (fl.fromAdm0 ?? '—');
  return `<li><span class="conn-kind">${copy.modes.flight}</span><strong>${esc(route)}</strong><span>${esc(fl.date)} · ${fmtNum(fl.distanceKm)} km</span></li>`;
}

function renderGroundItem(leg: GroundLeg, index: AtlasIndex): string {
  const fromName = index.citiesById.get(leg.fromCityId)?.name ?? leg.fromCityId;
  const toName = index.citiesById.get(leg.toCityId)?.name ?? leg.toCityId;
  return `<li><span class="conn-kind">${esc(modeLabel(leg.mode))}</span><strong>${esc(fromName)} → ${esc(toName)}</strong><span>${esc(leg.date)} · ${fmtNum(leg.distanceKm)} km</span></li>`;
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

  const stage = query<HTMLElement>('.globe-stage');
  const host = query<HTMLDivElement>('.native-globe');
  const statusNode = query<HTMLElement>('[data-testid="globe-status"]');
  const selectionNode = query<HTMLElement>('[data-testid="selection-status"]');
  const hoverReadout = query<HTMLElement>('[data-testid="hover-readout"]');
  const statusNotice = query<HTMLElement>('[data-testid="status-notice"]');
  const statsPrimary = query<HTMLElement>('.stats-primary');
  const statsSecondary = query<HTMLElement>('.stats-secondary');
  const syntheticBadge = query<HTMLElement>('.synthetic-badge');
  const indexList = query<HTMLElement>('.index-list');
  const detailPanel = query<HTMLElement>('[data-testid="detail-panel"]');
  const countryIndex = query<HTMLElement>('.country-index');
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
  let selection: GlobeSelection = null;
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
    } else if (hoveredCountry && atlasIndex && choroplethVisible) {
      const c = atlasIndex.countriesByAdm0.get(hoveredCountry);
      if (c) {
        const badge = atlasIndex.data.synthetic
          ? ` · ${copy.dataset.syntheticBadge}`
          : '';
        setText(
          hoverReadout,
          `${c.nameEs} · ${fmtNum(c.days)} ${copy.dataset.daysUnit}${badge}`,
        );
        hoverReadout.hidden = false;
      } else {
        hoverReadout.hidden = true;
      }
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
    const syntheticPill = atlasIndex.data.synthetic
      ? `<span class="synthetic-badge">${copy.dataset.syntheticBadge}</span>`
      : '';

    if (selection.kind === 'country') {
      const country: CountrySummary | undefined =
        atlasIndex.countriesByAdm0.get(selection.code);
      if (!country) {
        detailPanel.hidden = true;
        return;
      }
      const cities = atlasIndex.citiesByAdm0.get(country.adm0) ?? [];
      const trips = atlasIndex.tripsByAdm0.get(country.adm0) ?? [];
      detailPanel.dataset.detailKind = 'country';
      detailPanel.dataset.detailId = country.adm0;
      detailPanel.innerHTML =
        `<div class="detail-head"><div class="detail-eyebrow"><span>${esc(continentLabel(country.continent))}</span>${syntheticPill}</div><button class="icon-button detail-close" data-action="close-detail" aria-label="${copy.closeDetail}">${icon('close')}</button></div>` +
        `<h2 class="detail-title">${esc(country.nameEs)}</h2>` +
        `<dl class="detail-kpis"><div><dt>${copy.detail.days}</dt><dd>${fmtNum(country.days)}</dd></div><div><dt>${copy.detail.cities}</dt><dd>${fmtNum(country.citiesCount)}</dd></div><div class="kpi-wide"><dt>${copy.detail.period}</dt><dd>${esc(fmtRange(country.firstDate, country.lastDate))}</dd></div></dl>` +
        `<section class="detail-section"><h3>${copy.detail.citiesHeading}</h3><ul class="city-list">${cities
          .map(
            (city) =>
              `<li><button class="city-link" data-city="${esc(city.id)}"><span><strong>${esc(city.name)}</strong>${city.isBase ? `<small class="base-tag">${copy.dataset.baseBadge}</small>` : ''}</span><span class="city-days">${fmtNum(city.days)} d ${icon('arrow')}</span></button></li>`,
          )
          .join('')}</ul></section>` +
        `<section class="detail-section"><h3>${copy.detail.tripsHeading}</h3>${
          trips.length > 0
            ? `<ul class="trip-list">${trips.map(renderTripCard).join('')}</ul>`
            : `<p class="muted-note">${copy.detail.noTrips}</p>`
        }</section>`;
      detailPanel.hidden = false;
      return;
    }

    const city: CitySummary | undefined = atlasIndex.citiesById.get(
      selection.id,
    );
    if (!city) {
      detailPanel.hidden = true;
      return;
    }
    const country = atlasIndex.countriesByAdm0.get(city.adm0);
    const trips = atlasIndex.tripsByCityId.get(city.id) ?? [];
    const flights = atlasIndex.flightsByCityId.get(city.id) ?? [];
    const ground = atlasIndex.groundByCityId.get(city.id) ?? [];
    const subtitle = [city.region, country?.nameEs].filter(Boolean).join(' · ');
    detailPanel.dataset.detailKind = 'city';
    detailPanel.dataset.detailId = city.id;
    detailPanel.innerHTML =
      `<div class="detail-head">${country ? `<button class="back-country" data-country="${esc(country.adm0)}">${copy.detail.backToCountry} ${esc(country.nameEs)}</button>` : '<span></span>'}<button class="icon-button detail-close" data-action="close-detail" aria-label="${copy.closeDetail}">${icon('close')}</button></div>` +
      `<div class="detail-eyebrow"><span>${esc(subtitle)}</span>${city.isBase ? `<span class="base-tag">${copy.dataset.baseBadge}</span>` : ''}${syntheticPill}</div>` +
      `<h2 class="detail-title">${esc(city.name)}</h2>` +
      `<dl class="detail-kpis"><div><dt>${copy.detail.days}</dt><dd>${fmtNum(city.days)}</dd></div><div><dt>${copy.detail.visits}</dt><dd>${fmtNum(city.visits)}</dd></div><div class="kpi-wide"><dt>${copy.detail.period}</dt><dd>${esc(fmtRange(city.firstDate, city.lastDate))}</dd></div></dl>` +
      `<section class="detail-section"><h3>${copy.detail.tripsHeading}</h3>${
        trips.length > 0
          ? `<ul class="trip-list">${trips.map(renderTripCard).join('')}</ul>`
          : `<p class="muted-note">${copy.detail.noTrips}</p>`
      }</section>` +
      `<section class="detail-section"><h3>${copy.detail.connectionsHeading}</h3>${
        flights.length > 0 || ground.length > 0
          ? `<ul class="conn-list">${flights.map((f) => renderFlightItem(f, city.id)).join('')}${ground.map((g) => renderGroundItem(g, atlasIndex!)).join('')}</ul>`
          : `<p class="muted-note">${copy.detail.noConnections}</p>`
      }</section>`;
    detailPanel.hidden = false;
  };

  const renderDatasetUi = (): void => {
    if (!atlasIndex) return;
    const { data } = atlasIndex;
    const s = data.summary;
    setText(
      statsPrimary,
      `${fmtNum(s.countriesCount)} ${copy.dataset.countriesUnit} · ${fmtNum(s.citiesCount)} ${copy.dataset.citiesUnit}`,
    );
    setText(
      statsSecondary,
      `· ${fmtNum(s.tripsCount)} ${copy.dataset.tripsUnit}`,
    );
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

    indexList.innerHTML = data.countries
      .map(
        (c) =>
          `<button class="index-item" data-index-country="${esc(c.adm0)}"><span class="index-code">${esc(c.iso2)}</span><span class="index-name">${esc(c.nameEs)}</span><span class="index-days">${fmtNum(c.days)}d</span></button>`,
      )
      .join('');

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
    syncIndexState();
    renderDetailPanel();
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

  const pushDataToRenderer = (): void => {
    if (!renderer || !atlasIndex) return;
    renderer.setCountries(atlasIndex.countryEntries);
    renderer.setCountryStyles(atlasIndex.countryStyles);
    renderer.setDemoVisible(choroplethVisible);
    renderer.setCities(atlasIndex.data.cities);
    renderer.setFlights(atlasIndex.data.flights);
    renderer.setGroundLegs(atlasIndex.data.groundLegs);
    renderer.setFlightsVisible(flightsVisible);
    renderer.setGroundVisible(groundVisible);
    renderer.setCitiesVisible(citiesVisible);
    renderer.setSelection(selection);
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
  const clearSelection = (): void => {
    if (!selection) return;
    selection = null;
    renderer?.setSelection(null);
    setText(selectionNode, '');
    renderDetailPanel();
    syncIndexState();
  };
  const selectCountry = (adm0: string, focusStage = true): void => {
    if (!atlasIndex) return;
    const country = atlasIndex.countriesByAdm0.get(adm0);
    if (!country) return;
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
    updateControls();
  };
  const selectCity = (cityId: string, focusStage = true): void => {
    if (!atlasIndex) return;
    const city = atlasIndex.citiesById.get(cityId);
    if (!city) return;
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
    updateControls();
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
        countries: atlasIndex?.countryEntries ?? [],
        autoRotate,
        bordersVisible,
        demoVisible: choroplethVisible,
        flightsVisible,
        groundVisible,
        citiesVisible,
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
    else if (action === 'retry') initializeGlobe();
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
      if (tooltip.hidden && selection) {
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
      if (!tooltip.hidden) {
        event.preventDefault();
        hideTooltip();
      } else if (selection) {
        event.preventDefault();
        clearSelection();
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
  on(window, 'resize', positionTooltip);

  updateStatus(status);
  initializeGlobe();
  void fetchAtlasData(events.signal).then(
    (data) => {
      if (disposed || events.signal.aborted) return;
      atlasIndex = buildAtlasIndex(data);
      dataError = null;
      renderDatasetUi();
      pushDataToRenderer();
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
    renderer?.destroy();
    renderer = null;
    if (dialog.open) dialog.close();
    root.replaceChildren();
  };
}
