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

/** The map position saved in the address (`c` is south,west,north,east), or the fallback. */
export function savedMapView(params: { get(key: string): string | null }, fallback: MapView): MapView {
  const box = params.get("c")?.split(",").map(Number) ?? [];
  const inWorld = box.length === 4 && box.every(Number.isFinite)
    && Math.abs(box[0]) <= 90 && Math.abs(box[2]) <= 90 && Math.abs(box[1]) <= 180 && Math.abs(box[3]) <= 180;
  if (!inWorld) return fallback;
  const zoom = Number(params.get("z"));
  return { lat: (box[0] + box[2]) / 2, lng: (box[1] + box[3]) / 2, zoom: zoom >= 1 && zoom <= 19 ? zoom : fallback.zoom };
}
