import { create } from "zustand";
import { BBox } from "@/api/osmSource";
import type { LoadProgress } from "@/three/tiles/TileManager";
import { makeOrigin } from "@/three/tiles/geo";
import { loadLastView } from "./lastView";
import { embedStart } from "@/embed/view";
import sxit from "@/data/sxit.json";

/** Reuse the same review window as the school button on the selection map. */
export const DEFAULT_AREA: BBox = sxit.bbox;

export const DEFAULT_CENTER = { lat: (DEFAULT_AREA.south + DEFAULT_AREA.north) / 2, lng: (DEFAULT_AREA.west + DEFAULT_AREA.east) / 2 };

/** Keep an in-campus view, but never reopen a previously saved city instead of the school. */
const saved = loadLastView();
const { south, north, west, east } = DEFAULT_AREA;
const inCampus = saved && saved.lat >= south && saved.lat <= north && saved.lng >= west && saved.lng <= east;
export const START_VIEW = embedStart.view ?? (inCampus ? saved : null);

/** Scene origin (moved only after long travels, see TileManager.rebase): center of the first view. */
export const ORIGIN = makeOrigin(START_VIEW?.lat ?? DEFAULT_CENTER.lat, START_VIEW?.lng ?? DEFAULT_CENTER.lng);

export type NamedBuilding = { key: string; index: number; id: number; label: string; sub: string };

type AreaStore = {
  /** lat/lng under the camera target */
  center: { lat: number; lng: number };
  stats: { tiles: number; buildings: number; loading: number; failed: number };
  /** of the tiles the view needs, how many are drawn (the loading ring) */
  progress: LoadProgress;
  /** named buildings in the loaded tiles (for search) */
  named: NamedBuilding[];

  setCenter: (center: { lat: number; lng: number }) => void;
  setStats: (stats: AreaStore["stats"]) => void;
  setProgress: (progress: LoadProgress) => void;
  setNamed: (named: NamedBuilding[]) => void;
};

export const useAreaStore = create<AreaStore>((set) => ({
  center: { lat: ORIGIN.lat, lng: ORIGIN.lng },
  stats: { tiles: 0, buildings: 0, loading: 0, failed: 0 },
  progress: { done: 0, total: 0 },
  named: [],
  setCenter: (center) => set({ center }),
  setStats: (stats) => set({ stats }),
  setProgress: (progress) => set({ progress }),
  setNamed: (named) => set({ named }),
}));
