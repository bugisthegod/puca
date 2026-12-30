import type { Feature, LineString } from "geojson";
import type { BusVehicle } from "../../types";
import type { BusTripPopupData } from "./busPopup";

export interface BusMarkerEntry {
	marker: L.Marker;
	bus: BusVehicle;
	// busIconKey() of the bus the marker icon was last built from.
	iconKey: string;
	tripData?: BusTripPopupData | null;
	tripUpdatedAtMs?: number;
	// Latest GPS lat/lng — used for viewport culling and as the off-route LERP target.
	targetLat: number;
	targetLng: number;
	// Off-route LERP source: when GPS leaves the route polyline, the marker
	// blends from (correctionFromLat, correctionFromLng) → (targetLat, targetLng)
	// over BLEND_DURATION starting at correctionStartTime.
	correctionFromLat: number;
	correctionFromLng: number;
	correctionStartTime: number;
	routeLine: Feature<LineString> | null;
	routeLookup: Float64Array | null;
	routeLengthMeters: number | null;
	// Two-point interpolation buffer for the on-route branch. On each ping with
	// a new bus.timestamp:
	//   prevDistance = where the marker is currently rendered (so animation
	//                  always starts from the visible position — no jumps),
	//   currentDistance = newly projected distance from the GPS ping,
	//   animStartPerfMs = perf.now() at ping arrival,
	//   animDurationMs  = measured interval between the two GPS captures
	//                     (clamped 5-60s) — matches lerp speed to real bus speed.
	// RAF lerps prev → current over animDurationMs. After t=1 the marker sits
	// at currentDistance. Duplicate pings (same bus.timestamp from cache) leave
	// these fields untouched so the animation keeps running uninterrupted.
	prevDistance: number | null;
	currentDistance: number | null;
	animStartPerfMs: number | null;
	animDurationMs: number;
	offRoute: boolean; // true when GPS >150m from polyline
	// Render-skip flags: avoid redundant setLatLng + along() when position hasn't changed.
	settled: boolean; // LERP branch: true after blend completed and target rendered
	lastRenderedDistance: number | null; // path-constrained branch: last distance written to DOM
	// Cached trip metadata resolved from /api/bus/trip. Lets popupopen re-apply
	// variant highlight instantly on re-open without another round-trip.
	shapeId: string | null;
}
