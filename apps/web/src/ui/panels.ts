import type {
  AtlasIndex,
  CitySummary,
  CountrySummary,
  FlightLeg,
  GroundLeg,
  TripSummary,
} from '../data/atlas';
import {
  getTripConnections,
  type AtlasFilterState,
  type FilteredAtlasView,
  type FilterOptions,
  type PlaceTypeFilter,
  type SearchResult,
} from '../data/filters';
import type { GlobeSelection } from '../globe/types';
import { copy } from '../texts';

export type IconName =
  | 'home'
  | 'plus'
  | 'minus'
  | 'tilt'
  | 'rotate'
  | 'pause'
  | 'play'
  | 'help'
  | 'close'
  | 'arrow'
  | 'search'
  | 'sliders'
  | 'link';

const ESC_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => ESC_MAP[ch] ?? ch);

export const icon = (name: IconName): string =>
  `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;

export const fmtNum = (n: number): string => n.toLocaleString('es-ES');

export const fmtRange = (first: string, last: string): string =>
  first === last ? first : `${first} – ${last}`;

export const modeLabel = (mode: string): string =>
  (copy.modes as Record<string, string>)[mode] ?? copy.modes.other;

export const continentLabel = (code: string): string =>
  (copy.continents as Record<string, string>)[code] ?? code;

const placeTypeLabel = (kind: PlaceTypeFilter): string =>
  (copy.drawer.placeTypes as Record<string, string>)[kind] ?? kind;

export function renderTripCard(trip: TripSummary, active = false): string {
  const modes = trip.modes.map(modeLabel).join(' · ');
  return (
    `<li><button class="trip-card${active ? ' is-active' : ''}" data-trip="${esc(trip.id)}">` +
    `<div class="trip-head"><strong>${esc(trip.title)}</strong><span>${fmtNum(trip.days)} ${copy.dataset.daysUnit}</span></div>` +
    `<div class="trip-meta">${esc(fmtRange(trip.startDate, trip.endDate))}${modes ? ` · ${esc(modes)}` : ''} · ${fmtNum(trip.distanceKm)} km</div>` +
    `</button></li>`
  );
}

function renderFlightItem(fl: FlightLeg, currentCityId?: string): string {
  const outbound = currentCityId ? fl.fromCityId === currentCityId : false;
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

export function renderDetailPanelHtml(
  selection: GlobeSelection,
  index: AtlasIndex,
  tourStopIndex: number,
  tourPlaying: boolean,
  linkCopied: boolean,
): string | null {
  if (!selection) return null;
  const syntheticPill = index.data.synthetic
    ? `<span class="synthetic-badge">${copy.dataset.syntheticBadge}</span>`
    : '';
  const copyBtn = `<button class="copy-link" data-action="copy-link" aria-label="${copy.detail.copyLink}">${icon('link')}<span>${linkCopied ? copy.detail.linkCopied : copy.detail.copyLink}</span></button>`;

  if (selection.kind === 'country') {
    const country: CountrySummary | undefined = index.countriesByAdm0.get(
      selection.code,
    );
    if (!country) return null;
    const cities = index.citiesByAdm0.get(country.adm0) ?? [];
    const trips = index.tripsByAdm0.get(country.adm0) ?? [];
    return (
      `<div class="detail-head"><div class="detail-eyebrow"><span>${esc(continentLabel(country.continent))}</span>${syntheticPill}</div><button class="icon-button detail-close" data-action="close-detail" aria-label="${copy.closeDetail}">${icon('close')}</button></div>` +
      `<h2 class="detail-title">${esc(country.nameEs)}</h2>` +
      `<div class="detail-actions-row">${copyBtn}</div>` +
      `<dl class="detail-kpis"><div><dt>${copy.detail.days}</dt><dd>${fmtNum(country.days)}</dd></div><div><dt>${copy.detail.cities}</dt><dd>${fmtNum(country.citiesCount)}</dd></div><div class="kpi-wide"><dt>${copy.detail.period}</dt><dd>${esc(fmtRange(country.firstDate, country.lastDate))}</dd></div></dl>` +
      `<section class="detail-section"><h3>${copy.detail.citiesHeading}</h3><ul class="city-list">${cities
        .map(
          (city) =>
            `<li><button class="city-link" data-city="${esc(city.id)}"><span><strong>${esc(city.name)}</strong>${city.isBase ? `<small class="base-tag">${copy.dataset.baseBadge}</small>` : ''}</span><span class="city-days">${fmtNum(city.days)} d ${icon('arrow')}</span></button></li>`,
        )
        .join('')}</ul></section>` +
      `<section class="detail-section"><h3>${copy.detail.tripsHeading}</h3>${
        trips.length > 0
          ? `<ul class="trip-list">${trips.map((t) => renderTripCard(t)).join('')}</ul>`
          : `<p class="muted-note">${copy.detail.noTrips}</p>`
      }</section>`
    );
  }

  if (selection.kind === 'city') {
    const city: CitySummary | undefined = index.citiesById.get(selection.id);
    if (!city) return null;
    const country = index.countriesByAdm0.get(city.adm0);
    const trips = index.tripsByCityId.get(city.id) ?? [];
    const flights = index.flightsByCityId.get(city.id) ?? [];
    const ground = index.groundByCityId.get(city.id) ?? [];
    const subtitle = [city.region, country?.nameEs].filter(Boolean).join(' · ');
    return (
      `<div class="detail-head">${country ? `<button class="back-country" data-country="${esc(country.adm0)}">${copy.detail.backToCountry} ${esc(country.nameEs)}</button>` : '<span></span>'}<button class="icon-button detail-close" data-action="close-detail" aria-label="${copy.closeDetail}">${icon('close')}</button></div>` +
      `<div class="detail-eyebrow"><span>${esc(subtitle)}</span>${city.isBase ? `<span class="base-tag">${copy.dataset.baseBadge}</span>` : ''}${syntheticPill}</div>` +
      `<h2 class="detail-title">${esc(city.name)}</h2>` +
      `<div class="detail-actions-row">${copyBtn}</div>` +
      `<dl class="detail-kpis"><div><dt>${copy.detail.days}</dt><dd>${fmtNum(city.days)}</dd></div><div><dt>${copy.detail.visits}</dt><dd>${fmtNum(city.visits)}</dd></div><div class="kpi-wide"><dt>${copy.detail.period}</dt><dd>${esc(fmtRange(city.firstDate, city.lastDate))}</dd></div></dl>` +
      `<section class="detail-section"><h3>${copy.detail.tripsHeading}</h3>${
        trips.length > 0
          ? `<ul class="trip-list">${trips.map((t) => renderTripCard(t)).join('')}</ul>`
          : `<p class="muted-note">${copy.detail.noTrips}</p>`
      }</section>` +
      `<section class="detail-section"><h3>${copy.detail.connectionsHeading}</h3>${
        flights.length > 0 || ground.length > 0
          ? `<ul class="conn-list">${flights.map((f) => renderFlightItem(f, city.id)).join('')}${ground.map((g) => renderGroundItem(g, index)).join('')}</ul>`
          : `<p class="muted-note">${copy.detail.noConnections}</p>`
      }</section>`
    );
  }

  const trip = index.data.trips.find((t) => t.id === selection.id);
  if (!trip) return null;
  const conn = getTripConnections(trip, index);
  const countriesText = trip.countries
    .map((adm0) => index.countriesByAdm0.get(adm0)?.nameEs ?? adm0)
    .join(' · ');
  const stopCount = trip.stops.length;
  return (
    `<div class="detail-head"><div class="detail-eyebrow"><span>${esc(countriesText)}</span>${syntheticPill}</div><button class="icon-button detail-close" data-action="close-detail" aria-label="${copy.closeDetail}">${icon('close')}</button></div>` +
    `<h2 class="detail-title">${esc(trip.title)}</h2>` +
    `<div class="detail-actions-row">${copyBtn}</div>` +
    `<dl class="detail-kpis"><div><dt>${copy.detail.days}</dt><dd>${fmtNum(trip.days)}</dd></div><div><dt>${copy.detail.distance}</dt><dd>${fmtNum(trip.distanceKm)} km</dd></div><div class="kpi-wide"><dt>${copy.detail.period}</dt><dd>${esc(fmtRange(trip.startDate, trip.endDate))}</dd></div></dl>` +
    `<section class="detail-section"><h3>${copy.detail.tourHeading}</h3>` +
    `<div class="tour-controls">` +
    `<button class="chip-btn" data-tour="prev" aria-label="${copy.detail.tourPrev}"${stopCount <= 1 ? ' disabled' : ''}>←</button>` +
    `<button class="chip-btn tour-play-btn" data-tour="play" aria-label="${tourPlaying ? copy.detail.tourPause : copy.detail.tourPlay}" aria-pressed="${String(tourPlaying)}"${stopCount <= 1 ? ' disabled' : ''}>${icon(tourPlaying ? 'pause' : 'play')}<span>${tourPlaying ? copy.detail.tourPause : copy.detail.tourPlay}</span></button>` +
    `<button class="chip-btn" data-tour="next" aria-label="${copy.detail.tourNext}"${stopCount <= 1 ? ' disabled' : ''}>→</button>` +
    `</div></section>` +
    `<section class="detail-section"><h3>${copy.detail.stopsHeading} (${stopCount})</h3><ol class="tour-stops">${trip.stops
      .map(
        (stop, idx) =>
          `<li><button class="tour-stop${idx === tourStopIndex ? ' is-active' : ''}" data-tour-stop="${idx}"><span><strong>${esc(stop.cityName)}</strong><small>${fmtNum(stop.days)} d</small></span><span class="city-days">${idx + 1}/${stopCount}</span></button></li>`,
      )
      .join('')}</ol></section>` +
    `<section class="detail-section"><h3>${copy.detail.connectionsHeading}</h3>${
      conn.flights.length > 0 || conn.groundLegs.length > 0
        ? `<ul class="conn-list">${conn.flights.map((f) => renderFlightItem(f)).join('')}${conn.groundLegs.map((g) => renderGroundItem(g, index)).join('')}</ul>`
        : `<p class="muted-note">${copy.detail.noConnections}</p>`
    }</section>`
  );
}

export function renderTripsListHtml(
  view: FilteredAtlasView,
  synthetic: boolean,
  activeTripId: string | null,
): string {
  const banner = synthetic
    ? `<p class="synthetic-banner">${copy.dataset.syntheticNotice}</p>`
    : '';
  if (view.trips.length === 0) {
    return `${banner}<p class="muted-note">${copy.drawer.noTripsFiltered}</p>`;
  }
  return `${banner}<ul class="trip-list">${view.trips.map((t) => renderTripCard(t, t.id === activeTripId)).join('')}</ul>`;
}

const chip = (
  attr: string,
  value: string,
  label: string,
  active: boolean,
): string =>
  `<button class="filter-chip${active ? ' is-active' : ''}" ${attr}="${esc(value)}" aria-pressed="${String(active)}">${esc(label)}</button>`;

export function renderFiltersHtml(
  filters: AtlasFilterState,
  options: FilterOptions,
  view: FilteredAtlasView,
): string {
  const cLabel =
    view.countries.length === 1
      ? copy.dataset.countryUnit
      : copy.dataset.countriesUnit;
  const ciLabel =
    view.cities.length === 1 ? copy.dataset.cityUnit : copy.dataset.citiesUnit;
  const tLabel =
    view.trips.length === 1 ? copy.dataset.tripUnit : copy.dataset.tripsUnit;
  return (
    `<p class="filter-summary">${copy.drawer.summaryPrefix} <strong>${fmtNum(view.countries.length)} ${cLabel}</strong> · <strong>${fmtNum(view.cities.length)} ${ciLabel}</strong> · <strong>${fmtNum(view.trips.length)} ${tLabel}</strong></p>` +
    `<div class="filter-group"><h3>${copy.drawer.yearLabel}</h3><div class="filter-chips">` +
    chip('data-filter-year', '', copy.drawer.allOption, filters.year === null) +
    options.years
      .map((y) => chip('data-filter-year', y, y, filters.year === y))
      .join('') +
    `</div></div>` +
    `<div class="filter-group"><h3>${copy.drawer.continentLabel}</h3><div class="filter-chips">` +
    chip(
      'data-filter-continent',
      '',
      copy.drawer.allOption,
      filters.continent === null,
    ) +
    options.continents
      .map((c) =>
        chip(
          'data-filter-continent',
          c,
          continentLabel(c),
          filters.continent === c,
        ),
      )
      .join('') +
    `</div></div>` +
    `<div class="filter-group"><h3>${copy.drawer.modeLabel}</h3><div class="filter-chips">` +
    chip('data-filter-mode', '', copy.drawer.allOption, filters.mode === null) +
    options.modes
      .map((m) => chip('data-filter-mode', m, modeLabel(m), filters.mode === m))
      .join('') +
    `</div></div>` +
    `<div class="filter-group"><h3>${copy.drawer.placeTypeLabel}</h3><div class="filter-chips">` +
    options.placeTypes
      .map((p) =>
        chip(
          'data-filter-place',
          p,
          placeTypeLabel(p),
          filters.placeType === p,
        ),
      )
      .join('') +
    `</div></div>` +
    `<button class="text-button filter-reset" data-action="reset-filters"${view.activeFilterCount === 0 ? ' disabled' : ''}>${copy.drawer.resetFilters}</button>`
  );
}

export function renderSearchResultsHtml(results: SearchResult[]): string {
  if (results.length === 0) {
    return `<p class="muted-note search-empty">${copy.searchEmpty}</p>`;
  }
  return `<ul class="search-results">${results
    .map(
      (r) =>
        `<li><button class="search-item" data-search-kind="${r.kind}" data-search-id="${esc(r.id)}"><span class="conn-kind">${copy.searchKinds[r.kind]}</span><span class="search-text"><strong>${esc(r.title)}</strong><small>${esc(r.subtitle)}</small></span></button></li>`,
    )
    .join('')}</ul>`;
}
