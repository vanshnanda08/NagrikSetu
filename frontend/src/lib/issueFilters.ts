/**
 * Shows the complaint list or map with other filters.
 *
 * The filters live in the address so that a view can be shared, but only the
 * browser needs to know: the page is the same page. Asking the server for it
 * again, as `router.push` does, turned into the browser's own error page when
 * the connection was gone.
 */
export function showIssues(params: URLSearchParams) {
  const search = params.toString();
  window.history.pushState(null, "", search ? `/issues?${search}` : "/issues");
}

/** A page position from the address, where anything can be typed. */
export function pageOffset(value: string | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

export interface MapView { lat: number; lng: number; zoom: number }

/** The closest whole zoom that shows all of a GeoJSON boundary on a map of this many pixels, or null without one. */
export function viewOf(boundary: unknown, width: number, height: number): MapView | null {
  const lngs: number[] = [], lats: number[] = [];
  const collect = (part: unknown) => {
    if (!Array.isArray(part)) return;
    if (typeof part[0] === "number" && typeof part[1] === "number") { lngs.push(part[0]); lats.push(part[1]); }
    else part.forEach(collect);
  };
  collect((boundary as { coordinates?: unknown } | null | undefined)?.coordinates);
  if (!lngs.length) return null;
  const west = Math.min(...lngs), east = Math.max(...lngs), south = Math.min(...lats), north = Math.max(...lats);
  const lat = (south + north) / 2;
  // At zoom z the world is 256 * 2^z pixels round; a degree of latitude is taller than one of longitude away from the equator.
  const across = (width * 360) / (256 * Math.max(east - west, 1e-6));
  const down = (height * 360 * Math.cos((lat * Math.PI) / 180)) / (256 * Math.max(north - south, 1e-6));
  const zoom = Math.floor(Math.log2(Math.min(across, down)));
  return { lat, lng: (west + east) / 2, zoom: Math.min(18, Math.max(5, zoom)) };
}

/** The map position saved in the address (`c` is south,west,north,east), or the fallback. */
export function savedMapView(params: { get(key: string): string | null }, fallback: MapView): MapView {
  const box = params.get("c")?.split(",").map(Number) ?? [];
  const inWorld = box.length === 4 && box.every(Number.isFinite)
    && Math.abs(box[0]) <= 90 && Math.abs(box[2]) <= 90 && Math.abs(box[1]) <= 180 && Math.abs(box[3]) <= 180;
  if (!inWorld) return fallback;
  const zoom = Number(params.get("z"));
  return { lat: (box[0] + box[2]) / 2, lng: (box[1] + box[3]) / 2, zoom: zoom >= 1 && zoom <= 19 ? zoom : fallback.zoom };
}
