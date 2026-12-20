import type { AppMode } from "../types/tags";

export interface AppRoute {
  view: "hero" | "map";
  mode: AppMode;
  buildingId: string | null;
  tagId: string | null;
}

export function parseCurrentRoute(): AppRoute {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const params = new URLSearchParams(window.location.search);

  if (path === "/map" || path === "/admin") {
    const mode: AppMode = path === "/admin" || params.get("mode") === "admin" ? "admin" : "viewer";
    return {
      view: "map",
      mode,
      buildingId: params.get("building") || null,
      tagId: params.get("place") || null,
    };
  }

  return {
    view: "hero",
    mode: "viewer",
    buildingId: null,
    tagId: null,
  };
}

export function buildRouteUrl(route: AppRoute): string {
  if (route.view === "hero") {
    return "/";
  }
  const params = new URLSearchParams();
  if (route.mode === "admin") params.set("mode", "admin");
  if (route.buildingId) params.set("building", route.buildingId);
  if (route.tagId) params.set("place", route.tagId);
  const qs = params.toString();
  return qs ? `/map?${qs}` : "/map";
}

export function pushRoute(route: AppRoute, replace = false): void {
  const nextUrl = buildRouteUrl(route);
  const currentUrl = window.location.pathname + window.location.search;
  if (nextUrl === currentUrl) return;
  if (replace) {
    window.history.replaceState(route, "", nextUrl);
  } else {
    window.history.pushState(route, "", nextUrl);
  }
}
