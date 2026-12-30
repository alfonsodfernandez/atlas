import {
  dragCamera,
  isCoasting,
  MAX_RANGE,
  MIN_RANGE,
  moveCameraTo,
  pickGlobe,
  tiltCamera,
  zoomCameraAt,
  type CameraState,
} from './camera';
import { clamp } from './math';

interface Pointer {
  x: number;
  y: number;
  startX: number;
  startY: number;
  moved: boolean;
  button: number;
}

export function installGlobeInput(
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  cam: CameraState,
  pointers: Map<number, Pointer>,
  interact: () => void,
  changed: () => void,
  redraw: () => void,
  resize: () => void,
  isReady: () => boolean,
  countryAt: (lon: number, lat: number) => string | null,
  markerAt: (x: number, y: number) => string | null,
  setHover: (code: string | null) => void,
  setHoverMarker: (id: string | null) => void,
  onSelect: ((code: string | null) => void) | undefined,
  onSelectMarker: ((id: string | null) => void) | undefined,
  onLost: () => void,
  onRestored: () => void,
  onVis: (visible: boolean) => void,
  onCoast: () => void,
): () => void {
  const cleanup: Array<() => void> = [];
  let visible = true;

  const listen = (
    target: EventTarget,
    name: string,
    handler: EventListener,
    opts?: AddEventListenerOptions,
  ): void => {
    target.addEventListener(name, handler, opts);
    cleanup.push(() => target.removeEventListener(name, handler, opts));
  };

  const updateCursor = (x: number, y: number): void => {
    if (pointers.size > 0) {
      canvas.style.cursor = 'grabbing';
      return;
    }
    const markerId = markerAt(x, y);
    if (markerId) {
      setHoverMarker(markerId);
      setHover(null);
      canvas.style.cursor = 'pointer';
      return;
    }
    setHoverMarker(null);
    const hit = pickGlobe(cam, canvas, x, y, cam.pickA);
    const code = hit ? countryAt(hit.longitude, hit.latitude) : null;
    setHover(code);
    canvas.style.cursor = code ? 'pointer' : hit ? 'grab' : 'default';
  };

  const pointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.button !== 1) return;
    event.preventDefault();
    interact();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      button: event.button,
    });
    canvas.style.cursor = 'grabbing';
  };

  const pointerMove = (event: PointerEvent): void => {
    const prev = pointers.get(event.pointerId);
    if (!prev) {
      if (event.pointerType === 'mouse' && isReady())
        updateCursor(event.clientX, event.clientY);
      return;
    }
    const dx = event.clientX - prev.x;
    const dy = event.clientY - prev.y;
    if (
      !prev.moved &&
      Math.hypot(event.clientX - prev.startX, event.clientY - prev.startY) > 5
    )
      prev.moved = true;

    if (pointers.size >= 2) {
      let partner: Pointer | undefined;
      for (const p of pointers.values()) {
        if (p !== prev) {
          partner = p;
          break;
        }
      }
      if (!partner) return;
      const d0 = Math.hypot(prev.x - partner.x, prev.y - partner.y);
      const d1 = Math.hypot(
        event.clientX - partner.x,
        event.clientY - partner.y,
      );
      if (d1 > 1 && d0 > 1)
        zoomCameraAt(
          cam,
          canvas,
          (event.clientX + partner.x) * 0.5,
          (event.clientY + partner.y) * 0.5,
          (cam.orbit.range * d0) / d1,
        );
      tiltCamera(cam, dy, 0.003);
    } else if (prev.button === 1 || event.shiftKey) {
      tiltCamera(cam, dy, 0.006);
    } else {
      dragCamera(
        cam,
        canvas,
        prev.x,
        prev.y,
        event.clientX,
        event.clientY,
        dx,
        dy,
      );
    }
    prev.x = event.clientX;
    prev.y = event.clientY;
    changed();
  };

  const pointerUp = (event: PointerEvent): void => {
    const p = pointers.get(event.pointerId);
    const tap = Boolean(p && !p.moved && p.button === 0 && pointers.size === 1);
    pointers.delete(event.pointerId);
    if (canvas.hasPointerCapture(event.pointerId))
      canvas.releasePointerCapture(event.pointerId);
    if (tap && isReady()) {
      cam.vx = 0;
      cam.vy = 0;
      const markerId = markerAt(event.clientX, event.clientY);
      if (markerId) {
        setHoverMarker(null);
        setHover(null);
        onSelectMarker?.(markerId);
      } else {
        const hit = pickGlobe(
          cam,
          canvas,
          event.clientX,
          event.clientY,
          cam.pickA,
        );
        const country = hit ? countryAt(hit.longitude, hit.latitude) : null;
        if (country) {
          setHover(country);
          onSelect?.(country);
        } else if (hit) {
          onSelect?.(null);
        }
      }
    } else if (pointers.size === 0 && performance.now() - cam.dragAt > 80) {
      cam.vx = 0;
      cam.vy = 0;
    } else if (isCoasting(cam, pointers.size)) {
      onCoast();
    }
    if (event.pointerType === 'mouse' && isReady())
      updateCursor(event.clientX, event.clientY);
    else canvas.style.cursor = 'default';
  };

  listen(canvas, 'pointerdown', pointerDown as EventListener);
  listen(canvas, 'pointermove', pointerMove as EventListener);
  listen(canvas, 'pointerup', pointerUp as EventListener);
  listen(canvas, 'pointercancel', pointerUp as EventListener);
  listen(canvas, 'lostpointercapture', pointerUp as EventListener);
  listen(canvas, 'pointerleave', (() => {
    if (pointers.size === 0) {
      setHover(null);
      setHoverMarker(null);
      canvas.style.cursor = 'default';
    }
  }) as EventListener);
  listen(canvas, 'dblclick', ((event: MouseEvent) => {
    if (!isReady()) return;
    const hit = pickGlobe(cam, canvas, event.clientX, event.clientY, cam.pickA);
    if (!hit) return;
    event.preventDefault();
    interact();
    if (
      moveCameraTo(
        cam,
        {
          longitude: hit.longitude,
          latitude: hit.latitude,
          range: clamp(cam.orbit.range * 0.52, MIN_RANGE, MAX_RANGE),
          tilt: cam.orbit.tilt,
        },
        420,
        0,
      )
    )
      changed();
    else redraw();
  }) as EventListener);
  listen(
    canvas,
    'wheel',
    ((event: WheelEvent) => {
      event.preventDefault();
      interact();
      const delta =
        event.deltaY *
        (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? cam.h : 1);
      zoomCameraAt(
        cam,
        canvas,
        event.clientX,
        event.clientY,
        cam.orbit.range * Math.exp(clamp(delta, -300, 300) * 0.0015),
      );
      changed();
    }) as EventListener,
    { passive: false },
  );
  listen(canvas, 'webglcontextlost', ((event: Event) => {
    event.preventDefault();
    onLost();
  }) as EventListener);
  listen(canvas, 'webglcontextrestored', (() => onRestored()) as EventListener);
  listen(document, 'visibilitychange', (() => {
    onVis(visible && !document.hidden);
  }) as EventListener);

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  cleanup.push(() => resizeObserver.disconnect());
  const intersection = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1]?.isIntersecting ?? true;
    onVis(visible && !document.hidden);
  });
  intersection.observe(host);
  cleanup.push(() => intersection.disconnect());

  return () => {
    for (const fn of cleanup.splice(0)) fn();
    pointers.clear();
  };
}
