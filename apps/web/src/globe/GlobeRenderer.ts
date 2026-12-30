import {
  AUTO_FRAME_INTERVAL,
  computeCameraMvp,
  createCameraState,
  describeCamera,
  DETAIL_RANGE,
  goToTarget,
  HOME_LATITUDE,
  HOME_LONGITUDE,
  isCoasting,
  MAX_RANGE,
  MIN_RANGE,
  moveCameraTo,
  resizeCamera,
  rotateCamera,
  stepCamera,
  tiltCamera,
} from './camera';
import { createEarthMesh } from './geometry';
import { installGlobeInput } from './input';
import {
  buildRouteMesh,
  clusterCities,
  MARKER_STRIDE,
  packMarkerVertices,
  pickMarkerScreen,
  ROUTE_STRIDE,
  zoomLodBucket,
} from './layers';
import { clamp, degrees, homeRange, wrapLongitude } from './math';
import {
  earthFragment,
  earthVertex,
  markerFragment,
  markerVertex,
  routeFragment,
  routeVertex,
} from './shaders';
import {
  fetchMapPair,
  PALETTE_SIZE,
  pickCountryId,
  uploadMapPair,
  uploadPaletteTexture,
  type MapLayers,
  type MapPair,
  type TextureTargets,
} from './textures';
import { copy } from '../texts';
import type {
  CountryEntry,
  CountryStyle,
  GlobeCity,
  GlobeFlight,
  GlobeGroundLeg,
  GlobeHandle,
  GlobeMarker,
  GlobeProps,
  GlobeSelection,
  GlobeStatus,
} from './types';

interface Graphics extends TextureTargets {
  earthProg: WebGLProgram;
  earthVao: WebGLVertexArrayObject;
  mvp: WebGLUniformLocation | null;
  eye: WebGLUniformLocation | null;
  borders: WebGLUniformLocation | null;
  count: number;
  routeProg: WebGLProgram;
  routeVao: WebGLVertexArrayObject;
  routeVbo: WebGLBuffer;
  routeIbo: WebGLBuffer;
  routeMvp: WebGLUniformLocation | null;
  routeViewport: WebGLUniformLocation | null;
  routeTime: WebGLUniformLocation | null;
  routePulse: WebGLUniformLocation | null;
  routeIndexCount: number;
  routeUseUint32: boolean;
  markerProg: WebGLProgram;
  markerVao: WebGLVertexArrayObject;
  markerVbo: WebGLBuffer;
  markerMvp: WebGLUniformLocation | null;
  markerEye: WebGLUniformLocation | null;
  markerDpr: WebGLUniformLocation | null;
  markerCount: number;
}

const DEMO_COLOR: readonly [number, number, number] = [197, 95, 62];
const PULSE_WINDOW_MS = 2_200;

/** Cartographic WGS84 globe with dynamic choropleth, routes, and clustered city markers. */
export default function createGlobeRenderer(
  host: HTMLElement,
  options: GlobeProps,
): GlobeHandle {
  const canvas = document.createElement('canvas');
  const scratch = document.createElement('canvas');
  const abort = new AbortController();
  const gpuCleanup: Array<() => void> = [];
  const pointers = new Map();
  const cam = createCameraState(options.autoRotate, options.reducedMotion);
  const palette = new Uint8Array(PALETTE_SIZE * 4);
  const onAnimationFrame = (time: number) => frame(time);

  let countryEntries: readonly CountryEntry[] = options.countries;
  let demoStyles: CountryStyle[] = countryEntries.map((c) => ({
    id: c.id,
    color: DEMO_COLOR,
  }));
  let cities: readonly GlobeCity[] = [];
  let flights: readonly GlobeFlight[] = [];
  let groundLegs: readonly GlobeGroundLeg[] = [];
  let markers: GlobeMarker[] = [];
  let markerVerts: Float32Array | null = null;
  let selection: GlobeSelection = null;
  let bordersVisible = options.bordersVisible;
  let demoVisible = options.demoVisible;
  let flightsVisible = options.flightsVisible ?? true;
  let groundVisible = options.groundVisible ?? true;
  let citiesVisible = options.citiesVisible ?? true;
  let customStyles: readonly CountryStyle[] | null = null;
  let hoverCode: string | null = null;
  let hoverId = 0;
  let hoverMarkerId: string | null = null;
  let lastLod = -1;
  let routesDirty = true;
  let markersDirty = true;
  let flightPulseUntil = 0;
  let gl: WebGL2RenderingContext | null = null;
  let gpu: Graphics | null = null;
  let activeMap: MapPair | null = null;
  let pendingMap: MapPair | null = null;
  let layers: MapLayers | null = null;
  let layerW = 0;
  let layerH = 0;
  let uploading = false;
  let detailFetching = false;
  let detailRetryAt = 0;
  let loaded = false;
  let ready = false;
  let dead = false;
  let lost = false;
  let active = true;
  let raf = 0;
  let lastFrame = 0;
  let dirty = true;
  let frames = 0;
  let lastDraws = 0;
  let status: GlobeStatus = { state: 'loading' };
  let disposeInput = () => {};

  const report = (state: GlobeStatus['state'], message?: string): void => {
    if (dead) return;
    const next: GlobeStatus = { state, ...(message ? { message } : {}) };
    if (
      status.state === state &&
      status.message === next.message &&
      host.dataset.engineState === state
    )
      return;
    status = next;
    host.dataset.engineState = state;
    host.setAttribute('aria-busy', String(state === 'loading'));
    options.onStatus(next);
  };

  const stopRaf = (): void => {
    cancelAnimationFrame(raf);
    raf = 0;
  };

  const scheduleFrame = (): void => {
    if (!raf && !dead && !lost && loaded && gpu && active && !document.hidden)
      raf = requestAnimationFrame(onAnimationFrame);
  };

  const redraw = (): void => {
    dirty = true;
    scheduleFrame();
  };

  const triggerPulse = (): void => {
    if (cam.reduced || !flightsVisible || flights.length === 0) {
      flightPulseUntil = 0;
      return;
    }
    flightPulseUntil = performance.now() + PULSE_WINDOW_MS;
    scheduleFrame();
  };

  const syncPalette = (): void => {
    if (!gl || !gpu || lost) return;
    const activeStyles = demoVisible ? (customStyles ?? demoStyles) : [];
    gpu.palette = uploadPaletteTexture(
      gl,
      gpu.palette,
      palette,
      activeStyles,
      hoverId,
      customStyles === null,
    );
  };

  const uploadRoutes = (): void => {
    if (!gl || !gpu || lost) return;
    const mesh = buildRouteMesh(
      flights,
      groundLegs,
      flightsVisible,
      groundVisible,
      selection,
    );
    gl.bindVertexArray(gpu.routeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.routeVbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.routeIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
    gpu.routeIndexCount = mesh.indexCount;
    gpu.routeUseUint32 = mesh.useUint32;
    host.dataset.routeCount = String(mesh.routeCount);
    routesDirty = false;
  };

  const rebuildClusters = (force = false): void => {
    const lod = zoomLodBucket(cam.orbit.range);
    if (!force && lod === lastLod) return;
    lastLod = lod;
    markers = cities.length > 0 ? clusterCities(cities, cam.orbit.range) : [];
    const clusters = markers.filter((m) => m.kind === 'cluster').length;
    host.dataset.markerCount = String(markers.length);
    host.dataset.clusterCount = String(clusters);
    markersDirty = true;
  };

  const uploadMarkers = (): void => {
    if (!gl || !gpu || lost) return;
    if (!citiesVisible || markers.length === 0) {
      gpu.markerCount = 0;
      markersDirty = false;
      return;
    }
    markerVerts = packMarkerVertices(
      markers,
      selection,
      hoverMarkerId,
      markerVerts,
    );
    gl.bindVertexArray(gpu.markerVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.markerVbo);
    gl.bufferData(gl.ARRAY_BUFFER, markerVerts, gl.DYNAMIC_DRAW);
    gpu.markerCount = markers.length;
    markersDirty = false;
  };

  const setHover = (code: string | null): void => {
    const nextId = code
      ? (countryEntries.find((c) => c.code === code)?.id ?? 0)
      : 0;
    const nextCode = nextId ? code : null;
    if (hoverCode === nextCode) return;
    hoverCode = nextCode;
    hoverId = nextId;
    host.dataset.hoveredCountry = nextCode ?? '';
    if (gpu && !lost) {
      syncPalette();
      redraw();
    }
    options.onHoverCountry?.(nextCode);
  };

  const setHoverMarker = (id: string | null): void => {
    if (hoverMarkerId === id) return;
    hoverMarkerId = id;
    host.dataset.hoveredMarker = id ?? '';
    markersDirty = true;
    const found = id ? (markers.find((m) => m.id === id) ?? null) : null;
    options.onHoverMarker?.(found);
    redraw();
  };

  const countryAt = (longitude: number, latitude: number): string | null => {
    if (!demoVisible || !layers) return null;
    const id = pickCountryId(layers.pick, layerW, layerH, longitude, latitude);
    return id ? (countryEntries.find((c) => c.id === id)?.code ?? null) : null;
  };

  const markerAt = (clientX: number, clientY: number): string | null => {
    if (!citiesVisible || markers.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const hit = pickMarkerScreen(
      markers,
      cam.mvp,
      cam.pose.eye,
      clientX,
      clientY,
      rect,
      selection,
      hoverMarkerId,
    );
    return hit ? hit.id : null;
  };

  const own = <T>(res: T | null, free: (item: T) => void): T => {
    if (!res) throw new Error();
    gpuCleanup.push(() => free(res));
    return res;
  };

  const shader = (type: number, source: string): WebGLShader => {
    const context = gl!;
    const created = context.createShader(type);
    if (!created) throw new Error();
    context.shaderSource(created, source);
    context.compileShader(created);
    if (!context.getShaderParameter(created, context.COMPILE_STATUS)) {
      context.deleteShader(created);
      throw new Error();
    }
    return created;
  };

  const program = (vertex: string, fragment: string): WebGLProgram => {
    const context = gl!;
    const created = own(context.createProgram(), (p) =>
      context.deleteProgram(p),
    );
    let a: WebGLShader | undefined;
    let b: WebGLShader | undefined;
    try {
      a = shader(context.VERTEX_SHADER, vertex);
      b = shader(context.FRAGMENT_SHADER, fragment);
      context.attachShader(created, a);
      context.attachShader(created, b);
      context.linkProgram(created);
      if (!context.getProgramParameter(created, context.LINK_STATUS))
        throw new Error();
    } finally {
      if (a) context.deleteShader(a);
      if (b) context.deleteShader(b);
    }
    return created;
  };

  const buffer = (
    target: number,
    data: ArrayBufferView | null,
    usage: number = gl!.STATIC_DRAW,
  ): WebGLBuffer => {
    const context = gl!;
    const created = own(context.createBuffer(), (b) => context.deleteBuffer(b));
    context.bindBuffer(target, created);
    if (data) context.bufferData(target, data, usage);
    return created;
  };

  const releaseGraphics = (): void => {
    for (const fn of gpuCleanup.splice(0)) fn();
    gpu = null;
  };

  const createGraphics = (): void => {
    const context = gl!;
    releaseGraphics();
    const earthProg = program(earthVertex, earthFragment);
    const mesh = createEarthMesh();
    const earthVao = own(context.createVertexArray(), (v) =>
      context.deleteVertexArray(v),
    );
    context.bindVertexArray(earthVao);
    buffer(context.ARRAY_BUFFER, mesh.vertices);
    buffer(context.ELEMENT_ARRAY_BUFFER, mesh.indices);
    for (const [location, length, offset] of [
      [0, 3, 0],
      [1, 3, 12],
      [2, 2, 24],
    ]) {
      context.enableVertexAttribArray(location!);
      context.vertexAttribPointer(
        location!,
        length!,
        context.FLOAT,
        false,
        32,
        offset!,
      );
    }

    const routeProg = program(routeVertex, routeFragment);
    const routeVao = own(context.createVertexArray(), (v) =>
      context.deleteVertexArray(v),
    );
    context.bindVertexArray(routeVao);
    const routeVbo = buffer(context.ARRAY_BUFFER, null, context.DYNAMIC_DRAW);
    const routeIbo = buffer(
      context.ELEMENT_ARRAY_BUFFER,
      null,
      context.DYNAMIC_DRAW,
    );
    const routeStrideBytes = ROUTE_STRIDE * 4;
    for (const [loc, len, off] of [
      [0, 3, 0],
      [1, 3, 12],
      [2, 1, 24],
      [3, 1, 28],
      [4, 1, 32],
      [5, 1, 36],
      [6, 1, 40],
    ]) {
      context.enableVertexAttribArray(loc!);
      context.vertexAttribPointer(
        loc!,
        len!,
        context.FLOAT,
        false,
        routeStrideBytes,
        off!,
      );
    }

    const markerProg = program(markerVertex, markerFragment);
    const markerVao = own(context.createVertexArray(), (v) =>
      context.deleteVertexArray(v),
    );
    context.bindVertexArray(markerVao);
    const markerVbo = buffer(context.ARRAY_BUFFER, null, context.DYNAMIC_DRAW);
    const markerStrideBytes = MARKER_STRIDE * 4;
    for (const [loc, len, off] of [
      [0, 3, 0],
      [1, 3, 12],
      [2, 1, 24],
      [3, 1, 28],
    ]) {
      context.enableVertexAttribArray(loc!);
      context.vertexAttribPointer(
        loc!,
        len!,
        context.FLOAT,
        false,
        markerStrideBytes,
        off!,
      );
    }

    const locE = (name: string) => context.getUniformLocation(earthProg, name);
    const locR = (name: string) => context.getUniformLocation(routeProg, name);
    const locM = (name: string) => context.getUniformLocation(markerProg, name);
    const graphics: Graphics = {
      earthProg,
      earthVao,
      mvp: locE('uMvp'),
      eye: locE('uEye'),
      borders: locE('uBorders'),
      map: null,
      ids: null,
      palette: null,
      count: mesh.indices.length,
      routeProg,
      routeVao,
      routeVbo,
      routeIbo,
      routeMvp: locR('uMvp'),
      routeViewport: locR('uViewport'),
      routeTime: locR('uTime'),
      routePulse: locR('uPulse'),
      routeIndexCount: 0,
      routeUseUint32: false,
      markerProg,
      markerVao,
      markerVbo,
      markerMvp: locM('uMvp'),
      markerEye: locM('uEye'),
      markerDpr: locM('uDpr'),
      markerCount: 0,
    };
    gpu = graphics;
    gpuCleanup.push(() => {
      for (const tex of [graphics.map, graphics.ids, graphics.palette])
        if (tex) context.deleteTexture(tex);
    });
    context.useProgram(earthProg);
    for (const [name, unit] of [
      ['uMap', 0],
      ['uIds', 1],
      ['uPalette', 2],
    ] as const)
      context.uniform1i(locE(name), unit);
    context.uniform1i(graphics.borders, Number(bordersVisible));
    context.clearColor(243 / 255, 239 / 255, 230 / 255, 1);
    context.enable(context.DEPTH_TEST);
    context.depthFunc(context.LEQUAL);
    context.blendFunc(context.SRC_ALPHA, context.ONE_MINUS_SRC_ALPHA);
    context.enable(context.CULL_FACE);
    context.cullFace(context.BACK);
    syncPalette();
    routesDirty = true;
    markersDirty = true;
    rebuildClusters(true);
    uploadRoutes();
    uploadMarkers();
  };

  const uploadMaps = async (): Promise<void> => {
    if (uploading || lost || !gpu || dead || gl?.isContextLost()) return;
    uploading = true;
    try {
      while (pendingMap && !lost && !dead && gpu && !gl?.isContextLost()) {
        const source = pendingMap;
        const graphics = gpu;
        try {
          const uploaded = await uploadMapPair(
            gl!,
            graphics,
            source,
            scratch,
            layers,
            () => !abort.signal.aborted && gpu === graphics,
          );
          if (!uploaded) break;
          layers = uploaded.layers;
          layerW = uploaded.width;
          layerH = uploaded.height;
          activeMap = source;
          host.dataset.mapDetail = source.detail ? 'detail' : 'base';
          loaded = true;
          if (source.detail) {
            detailFetching = false;
            detailRetryAt = 0;
            if (ready && status.message === copy.errors.detailUnavailable)
              report('ready');
          }
          redraw();
          if (pendingMap === source) pendingMap = null;
        } catch {
          if (pendingMap === source) pendingMap = null;
          if (abort.signal.aborted) break;
          if (source.detail && activeMap && !activeMap.detail) {
            detailFetching = false;
            detailRetryAt = performance.now() + 15_000;
            if (!loaded) pendingMap = activeMap;
            else report('ready', copy.errors.detailUnavailable);
          } else {
            report('error', copy.errors.mapLoad);
          }
        }
      }
    } finally {
      uploading = false;
      if (pendingMap && !lost && !dead && gpu && !gl?.isContextLost())
        void uploadMaps();
    }
  };

  const queueMap = (source: MapPair): void => {
    if (dead || (activeMap?.detail && !source.detail)) return;
    if (!pendingMap || source.detail || !pendingMap.detail) pendingMap = source;
    void uploadMaps();
  };

  const signal = abort.signal;
  const fetchAndQueue = (detail: boolean, onError: () => void): void => {
    void fetchMapPair(detail, signal).then((pair) => {
      if (!signal.aborted) queueMap(pair);
    }, onError);
  };

  const loadBase = (): void => {
    fetchAndQueue(false, () => {
      if (!signal.aborted) report('error', copy.errors.mapLoad);
    });
  };

  const loadDetail = (): void => {
    if (
      !ready ||
      !cam.moved ||
      cam.orbit.range > DETAIL_RANGE ||
      detailFetching ||
      activeMap?.detail ||
      pendingMap?.detail ||
      performance.now() < detailRetryAt
    )
      return;
    detailFetching = true;
    fetchAndQueue(true, () => {
      detailFetching = false;
      detailRetryAt = performance.now() + 15_000;
      if (!signal.aborted && !lost && ready)
        report('ready', copy.errors.detailUnavailable);
    });
  };

  const interact = (): void => {
    cam.anim = null;
    cam.vx = 0;
    cam.vy = 0;
    cam.intro = false;
    cam.moved = true;
    cam.auto = false;
    options.onInteraction();
  };

  const changed = (): void => {
    cam.orbit.longitude = wrapLongitude(cam.orbit.longitude);
    describeCamera(cam, host);
    rebuildClusters();
    redraw();
    loadDetail();
  };

  const resize = (): void => {
    if (dead) return;
    resizeCamera(cam, host, canvas, gl, lost);
    redraw();
  };

  const moveTo = (target: typeof cam.orbit, duration = 850, arcLift = 0) => {
    if (moveCameraTo(cam, target, duration, arcLift)) changed();
    else redraw();
  };

  const draw = (time: number, pulsing: boolean): void => {
    const context = gl;
    const graphics = gpu;
    if (!context || !graphics || context.isContextLost()) return;
    if (routesDirty) uploadRoutes();
    if (markersDirty) uploadMarkers();
    const nextPose = computeCameraMvp(cam);
    context.depthMask(true);
    context.clear(context.COLOR_BUFFER_BIT | context.DEPTH_BUFFER_BIT);
    context.disable(context.BLEND);
    context.enable(context.CULL_FACE);
    context.useProgram(graphics.earthProg);
    context.bindVertexArray(graphics.earthVao);
    context.uniformMatrix4fv(graphics.mvp, false, cam.mvp);
    context.uniform3fv(graphics.eye, nextPose.eye);
    context.uniform1i(graphics.borders, Number(bordersVisible));
    context.drawElements(
      context.TRIANGLES,
      graphics.count,
      context.UNSIGNED_SHORT,
      0,
    );
    let draws = 1;

    if (graphics.routeIndexCount > 0) {
      context.depthMask(false);
      context.enable(context.BLEND);
      context.disable(context.CULL_FACE);
      context.useProgram(graphics.routeProg);
      context.bindVertexArray(graphics.routeVao);
      context.uniformMatrix4fv(graphics.routeMvp, false, cam.mvp);
      context.uniform2f(graphics.routeViewport, cam.w, cam.h);
      context.uniform1f(graphics.routeTime, time * 0.001);
      context.uniform1f(graphics.routePulse, pulsing ? 1 : 0);
      context.drawElements(
        context.TRIANGLES,
        graphics.routeIndexCount,
        graphics.routeUseUint32 ? context.UNSIGNED_INT : context.UNSIGNED_SHORT,
        0,
      );
      draws += 1;
    }

    if (citiesVisible && graphics.markerCount > 0) {
      context.depthMask(false);
      context.enable(context.BLEND);
      context.useProgram(graphics.markerProg);
      context.bindVertexArray(graphics.markerVao);
      context.uniformMatrix4fv(graphics.markerMvp, false, cam.mvp);
      context.uniform3fv(graphics.markerEye, nextPose.eye);
      context.uniform1f(graphics.markerDpr, canvas.width / Math.max(cam.w, 1));
      context.drawArrays(context.POINTS, 0, graphics.markerCount);
      draws += 1;
    }

    if (draws !== lastDraws) {
      lastDraws = draws;
      host.dataset.drawCalls = String(draws);
    }
    frames += 1;
    host.dataset.frameCount = String(frames);
  };

  const frame = (time: number): void => {
    raf = 0;
    if (dead || lost || !active || document.hidden) return;
    const animating = cam.anim !== null;
    const coast = isCoasting(cam, pointers.size);
    const rotating = ready && cam.auto && !cam.reduced && !animating && !coast;
    const pulsing =
      ready &&
      !cam.reduced &&
      flightsVisible &&
      flights.length > 0 &&
      (rotating || time < flightPulseUntil);
    if (
      !dirty &&
      !animating &&
      !coast &&
      ((!rotating && !pulsing) || time - lastFrame < AUTO_FRAME_INTERVAL - 2)
    ) {
      if (rotating || pulsing) scheduleFrame();
      return;
    }
    dirty = false;
    if (stepCamera(cam, host, time, lastFrame, coast, rotating)) {
      rebuildClusters();
      loadDetail();
    }
    lastFrame = time;
    try {
      draw(time, pulsing);
      if (rotating) {
        const [x, , z] = cam.pose.eye;
        host.dataset.cameraLongitude = degrees(Math.atan2(-z, x)).toFixed(5);
      }
      if (loaded && !ready) {
        ready = true;
        report('ready');
        if (flightsVisible && flights.length > 0 && !cam.reduced)
          triggerPulse();
        if (cam.intro) {
          cam.intro = false;
          if (!cam.reduced)
            moveTo(
              {
                longitude: HOME_LONGITUDE,
                latitude: HOME_LATITUDE,
                range: homeRange(cam.w / cam.h),
                tilt: 0,
              },
              1_100,
              0,
            );
        }
        loadDetail();
      }
    } catch {
      ready = false;
      report('error', copy.errors.render);
      return;
    }
    if (
      cam.anim ||
      isCoasting(cam, pointers.size) ||
      (ready && cam.auto && !cam.reduced) ||
      (!cam.reduced &&
        flightsVisible &&
        flights.length > 0 &&
        time < flightPulseUntil)
    )
      scheduleFrame();
  };

  const data = host.dataset;
  data.testid = 'atlas-globe';
  data.engine = 'native-webgl2';
  data.frameCount = '0';
  data.drawCalls = '0';
  data.mapDetail = 'base';
  data.hoveredCountry = '';
  data.hoveredMarker = '';
  data.markerCount = '0';
  data.clusterCount = '0';
  data.routeCount = '0';
  canvas.setAttribute('aria-label', copy.canvasLabel);
  canvas.tabIndex = -1;
  host.append(canvas);
  report('loading');
  try {
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      powerPreference: 'low-power',
    });
    if (!gl) throw new Error();
    loadBase();
    createGraphics();
    disposeInput = installGlobeInput(
      host,
      canvas,
      cam,
      pointers,
      interact,
      changed,
      redraw,
      resize,
      () => ready,
      countryAt,
      markerAt,
      setHover,
      setHoverMarker,
      options.onSelectCountry,
      (id) => {
        const marker = id ? (markers.find((m) => m.id === id) ?? null) : null;
        options.onSelectMarker?.(marker);
      },
      () => {
        lost = true;
        gpuCleanup.length = 0;
        gpu = null;
        stopRaf();
        ready = false;
        loaded = false;
        report('error', copy.errors.contextLost);
      },
      () => {
        if (dead) return;
        try {
          lost = false;
          createGraphics();
          resize();
          if (activeMap) queueMap(activeMap);
          else void uploadMaps();
        } catch {
          releaseGraphics();
          report('error', copy.errors.contextRestore);
        }
      },
      (visible) => {
        active = visible;
        lastFrame = 0;
        if (!visible) stopRaf();
        else redraw();
      },
      () => {
        lastFrame = 0;
        scheduleFrame();
      },
    );
    resize();
  } catch {
    abort.abort();
    releaseGraphics();
    report('error', copy.errors.webgl);
  }

  return {
    home(): void {
      interact();
      cam.moved = false;
      moveTo({
        longitude: HOME_LONGITUDE,
        latitude: HOME_LATITUDE,
        range: homeRange(cam.w / cam.h),
        tilt: 0,
      });
    },
    goTo(
      longitude: number,
      latitude: number,
      range?: number,
      span?: number,
    ): void {
      if (
        !Number.isFinite(longitude) ||
        !Number.isFinite(latitude) ||
        (range !== undefined && !Number.isFinite(range)) ||
        (span !== undefined && !Number.isFinite(span))
      )
        return;
      interact();
      if (goToTarget(cam, longitude, latitude, range, span)) changed();
      else redraw();
    },
    zoomIn(): void {
      interact();
      cam.orbit.range = clamp(cam.orbit.range * 0.78, MIN_RANGE, MAX_RANGE);
      changed();
    },
    zoomOut(): void {
      interact();
      cam.orbit.range = clamp(cam.orbit.range * 1.28, MIN_RANGE, MAX_RANGE);
      changed();
    },
    rotate(direction: number): void {
      interact();
      rotateCamera(cam, direction);
      changed();
    },
    tilt(): void {
      interact();
      tiltCamera(cam);
      changed();
    },
    setAutoRotate(value: boolean): void {
      cam.auto = value;
      lastFrame = 0;
      if (value) redraw();
      else if (
        !dirty &&
        !cam.anim &&
        !isCoasting(cam, pointers.size) &&
        performance.now() >= flightPulseUntil
      )
        stopRaf();
    },
    setBordersVisible(value: boolean): void {
      bordersVisible = value;
      redraw();
    },
    setDemoVisible(value: boolean): void {
      demoVisible = value;
      if (!value) setHover(null);
      syncPalette();
      redraw();
    },
    setFlightsVisible(value: boolean): void {
      flightsVisible = value;
      routesDirty = true;
      if (value) triggerPulse();
      else flightPulseUntil = 0;
      redraw();
    },
    setGroundVisible(value: boolean): void {
      groundVisible = value;
      routesDirty = true;
      redraw();
    },
    setCitiesVisible(value: boolean): void {
      citiesVisible = value;
      if (!value) setHoverMarker(null);
      markersDirty = true;
      redraw();
    },
    setHoveredCountry(code: string | null): void {
      if (code !== null && !demoVisible) return;
      setHover(code);
    },
    setCountries(entries: readonly CountryEntry[]): void {
      countryEntries = entries;
      demoStyles = entries.map((c) => ({ id: c.id, color: DEMO_COLOR }));
      if (hoverCode) {
        hoverId = entries.find((c) => c.code === hoverCode)?.id ?? 0;
        if (!hoverId) hoverCode = null;
      }
      syncPalette();
      redraw();
    },
    setCountryStyles(styles: readonly CountryStyle[]): void {
      customStyles = styles;
      syncPalette();
      redraw();
    },
    setCities(next: readonly GlobeCity[]): void {
      cities = next;
      rebuildClusters(true);
      markersDirty = true;
      redraw();
    },
    setFlights(next: readonly GlobeFlight[]): void {
      flights = next;
      routesDirty = true;
      if (ready && flightsVisible && next.length > 0) triggerPulse();
      redraw();
    },
    setGroundLegs(next: readonly GlobeGroundLeg[]): void {
      groundLegs = next;
      routesDirty = true;
      redraw();
    },
    setSelection(next: GlobeSelection): void {
      selection = next;
      routesDirty = true;
      markersDirty = true;
      if (next && flightsVisible && flights.length > 0) triggerPulse();
      redraw();
    },
    setReducedMotion(value: boolean): void {
      cam.reduced = value;
      if (value) {
        cam.intro = false;
        cam.vx = 0;
        cam.vy = 0;
        flightPulseUntil = 0;
        if (cam.anim) moveTo(cam.anim.to);
      }
      lastFrame = 0;
      redraw();
    },
    destroy(): void {
      if (dead) return;
      dead = true;
      abort.abort();
      cancelAnimationFrame(raf);
      disposeInput();
      releaseGraphics();
      activeMap = null;
      pendingMap = null;
      layers = null;
      layerW = 0;
      layerH = 0;
      scratch.width = 0;
      scratch.height = 0;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}
