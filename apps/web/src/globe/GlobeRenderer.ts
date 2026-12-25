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
import { clamp, degrees, homeRange, wrapLongitude } from './math';
import { earthFragment, earthVertex } from './shaders';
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
  CountryStyle,
  GlobeHandle,
  GlobeProps,
  GlobeStatus,
} from './types';

interface Graphics extends TextureTargets {
  mvp: WebGLUniformLocation | null;
  eye: WebGLUniformLocation | null;
  borders: WebGLUniformLocation | null;
  count: number;
}

const DEMO_COLOR: readonly [number, number, number] = [197, 95, 62];

/** One opaque cartographic globe, drawn only when needed. */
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
  const demoStyles: CountryStyle[] = options.countries.map((c) => ({
    id: c.id,
    color: DEMO_COLOR,
  }));
  const palette = new Uint8Array(PALETTE_SIZE * 4);
  const onAnimationFrame = (time: number) => frame(time);

  let bordersVisible = options.bordersVisible;
  let demoVisible = options.demoVisible;
  let customStyles: readonly CountryStyle[] | null = null;
  let hoverCode: string | null = null;
  let hoverId = 0;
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

  const syncPalette = (): void => {
    if (!gl || !gpu || lost) return;
    gpu.palette = uploadPaletteTexture(
      gl,
      gpu.palette,
      palette,
      customStyles ?? (demoVisible ? demoStyles : []),
      hoverId,
      customStyles === null,
    );
  };

  const setHover = (code: string | null): void => {
    const nextId = code
      ? (options.countries.find((c) => c.code === code)?.id ?? 0)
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

  const countryAt = (longitude: number, latitude: number): string | null => {
    if ((!demoVisible && customStyles === null) || !layers) return null;
    const id = pickCountryId(layers.pick, layerW, layerH, longitude, latitude);
    return id
      ? (options.countries.find((c) => c.id === id)?.code ?? null)
      : null;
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

  const buffer = (target: number, data: ArrayBufferView): WebGLBuffer => {
    const context = gl!;
    const created = own(context.createBuffer(), (b) => context.deleteBuffer(b));
    context.bindBuffer(target, created);
    context.bufferData(target, data, context.STATIC_DRAW);
    return created;
  };

  const releaseGraphics = (): void => {
    for (const fn of gpuCleanup.splice(0)) fn();
    gpu = null;
  };

  const createGraphics = (): void => {
    const context = gl!;
    releaseGraphics();
    const compiled = program(earthVertex, earthFragment);
    const mesh = createEarthMesh();
    const sphereVao = own(context.createVertexArray(), (v) =>
      context.deleteVertexArray(v),
    );
    context.bindVertexArray(sphereVao);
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
    const loc = (name: string) => context.getUniformLocation(compiled, name);
    const graphics: Graphics = {
      mvp: loc('uMvp'),
      eye: loc('uEye'),
      borders: loc('uBorders'),
      map: null,
      ids: null,
      palette: null,
      count: mesh.indices.length,
    };
    gpu = graphics;
    gpuCleanup.push(() => {
      for (const tex of [graphics.map, graphics.ids, graphics.palette])
        if (tex) context.deleteTexture(tex);
    });
    context.useProgram(compiled);
    for (const [name, unit] of [
      ['uMap', 0],
      ['uIds', 1],
      ['uPalette', 2],
    ] as const)
      context.uniform1i(loc(name), unit);
    context.uniform1i(graphics.borders, Number(bordersVisible));
    context.clearColor(243 / 255, 239 / 255, 230 / 255, 1);
    context.disable(context.BLEND);
    context.disable(context.DEPTH_TEST);
    context.enable(context.CULL_FACE);
    context.cullFace(context.BACK);
    syncPalette();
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

  const draw = (): void => {
    const context = gl;
    const graphics = gpu;
    if (!context || !graphics || context.isContextLost()) return;
    const nextPose = computeCameraMvp(cam);
    context.clear(context.COLOR_BUFFER_BIT);
    context.uniformMatrix4fv(graphics.mvp, false, cam.mvp);
    context.uniform3fv(graphics.eye, nextPose.eye);
    context.drawElements(
      context.TRIANGLES,
      graphics.count,
      context.UNSIGNED_SHORT,
      0,
    );
    if (frames === 0) host.dataset.drawCalls = '1';
    frames += 1;
    host.dataset.frameCount = String(frames);
  };

  const frame = (time: number): void => {
    raf = 0;
    if (dead || lost || !active || document.hidden) return;
    const animating = cam.anim !== null;
    const coast = isCoasting(cam, pointers.size);
    const rotating = ready && cam.auto && !cam.reduced && !animating && !coast;
    if (
      !dirty &&
      !animating &&
      !coast &&
      (!rotating || time - lastFrame < AUTO_FRAME_INTERVAL - 2)
    ) {
      if (rotating) scheduleFrame();
      return;
    }
    dirty = false;
    if (stepCamera(cam, host, time, lastFrame, coast, rotating)) loadDetail();
    lastFrame = time;
    try {
      draw();
      if (rotating) {
        const [x, , z] = cam.pose.eye;
        host.dataset.cameraLongitude = degrees(Math.atan2(-z, x)).toFixed(5);
      }
      if (loaded && !ready) {
        ready = true;
        report('ready');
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
      (ready && cam.auto && !cam.reduced)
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
  canvas.setAttribute('aria-label', copy.canvasLabel);
  canvas.tabIndex = -1;
  host.append(canvas);
  report('loading');
  try {
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: false,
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
      setHover,
      options.onSelectCountry,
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
      else if (!dirty && !cam.anim && !isCoasting(cam, pointers.size))
        stopRaf();
    },
    setBordersVisible(value: boolean): void {
      bordersVisible = value;
      if (gpu && !lost) gl!.uniform1i(gpu.borders, Number(value));
      redraw();
    },
    setDemoVisible(value: boolean): void {
      demoVisible = value;
      if (!value && customStyles === null) setHover(null);
      syncPalette();
      redraw();
    },
    setHoveredCountry(code: string | null): void {
      if (code !== null && !demoVisible && customStyles === null) return;
      setHover(code);
    },
    setCountryStyles(styles: readonly CountryStyle[]): void {
      customStyles = styles;
      syncPalette();
      redraw();
    },
    setReducedMotion(value: boolean): void {
      cam.reduced = value;
      if (value) {
        cam.intro = false;
        cam.vx = 0;
        cam.vy = 0;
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
