import { afterEach, describe, expect, test } from "bun:test";
import {
	__testing,
	decideScheduleVehicleArrival,
	decideStopArrival,
	type GtfsVehiclePosition,
	getAllBusStops,
	getAllBusVehicles,
	getAllOperatorsBusVehicles,
	getBusRouteShape,
	getBusRoutes,
	getBusTripStops,
	getBusTripUpdateRealtimeHealth,
	getBusVehicleRealtimeHealth,
	getGtfsrHealthSnapshot,
	getGtfsrVehiclePositions,
	getTrainRouteShape,
	type LiveTripData,
	mergeTripStops,
	type ScheduledRow,
	searchBusStops,
	shouldConsiderStopArrivalTrip,
} from "../src/gtfsr";
import { activeTripInstances } from "../src/gtfsr/arrivals";
import {
	createTripClock,
	parseServiceDay,
	resolveTripStopUpdates,
	tripClockSeconds,
	tripEndDelay,
} from "../src/gtfsr/timing";
import {
	getCachedTripUpdates,
	getTripUpdateCacheMeta,
	refreshTripUpdatesIfDue,
} from "../src/gtfsr/tripUpdates";

// Resolve current feed IDs so upstream ID migrations do not break cache tests.
function routeId(
	operator: "dublinbus" | "buseireann",
	shortName: string,
): string {
	const route = getBusRoutes(operator).find(
		(route) => route.shortName === shortName,
	);
	if (!route) throw new Error(`Missing test route: ${operator}/${shortName}`);
	return route.id;
}

const dublin38A = routeId("dublinbus", "38A");
const dublin1 = routeId("dublinbus", "1");
const eireann100 = routeId("buseireann", "100");

const stops = {
	S1: { name: "Stop One", lat: 53.1, lng: -6.1 },
	S2: { name: "Stop Two", lat: 53.2, lng: -6.2 },
	S3: { name: "Stop Three", lat: 53.3, lng: -6.3 },
	S4: { name: "Stop Four", lat: 53.4, lng: -6.4 },
};

const scheduledFour: ScheduledRow[] = [
	{ sequence: 1, stopId: "S1", arrivalSec: 1000 },
	{ sequence: 2, stopId: "S2", arrivalSec: 1100 },
	{ sequence: 3, stopId: "S3", arrivalSec: 1200 },
	{ sequence: 4, stopId: "S4", arrivalSec: 1300 },
];

describe("mergeTripStops", () => {
	test("returns null when no scheduled rows and no live trip", () => {
		expect(mergeTripStops("T1", [], undefined, stops)).toBeNull();
	});

	test("propagates delay from prior stop with explicit update", () => {
		const live: LiveTripData = {
			routeId: "R1",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 2,
					stopId: "S2",
					arrivalDelaySec: 60,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const result = mergeTripStops("T1", scheduledFour, live, stops);
		expect(result).not.toBeNull();
		// Stop 1 has no prior delay → null
		expect(result?.stops[0]?.arrivalDelaySec).toBeNull();
		expect(result?.stops[0]?.expectedArrivalSec).toBeNull();
		// Stop 2 has explicit delay
		expect(result?.stops[1]?.arrivalDelaySec).toBe(60);
		expect(result?.stops[1]?.expectedArrivalSec).toBe(1160);
		// Stops 3 and 4 inherit the propagated delay
		expect(result?.stops[2]?.arrivalDelaySec).toBe(60);
		expect(result?.stops[2]?.expectedArrivalSec).toBe(1260);
		expect(result?.stops[3]?.arrivalDelaySec).toBe(60);
		expect(result?.stops[3]?.expectedArrivalSec).toBe(1360);
	});

	test("treats arrivalDelaySec === 0 as an explicit update (not propagation)", () => {
		const live: LiveTripData = {
			routeId: "R1",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 1,
					stopId: "S1",
					arrivalDelaySec: 120,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
				{
					sequence: 3,
					stopId: "S3",
					arrivalDelaySec: 0,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const result = mergeTripStops("T1", scheduledFour, live, stops)!;
		expect(result.stops[0]?.arrivalDelaySec).toBe(120);
		// Stop 2 has no explicit, inherits 120 from stop 1
		expect(result.stops[1]?.arrivalDelaySec).toBe(120);
		// Stop 3 explicit 0 — should override, NOT inherit 120
		expect(result.stops[2]?.arrivalDelaySec).toBe(0);
		expect(result.stops[2]?.expectedArrivalSec).toBe(1200);
		// Stop 3 was explicit, so stop 4 inherits 0 (not 120)
		expect(result.stops[3]?.arrivalDelaySec).toBe(0);
		expect(result.stops[3]?.expectedArrivalSec).toBe(1300);
		// Both explicit-delay stops get isCurrent? No — only the FIRST.
		expect(result.stops[0]?.isCurrent).toBe(true);
		expect(result.stops[2]?.isCurrent).toBe(false);
	});

	test("isCurrent is set on the first stop with an explicit delay only", () => {
		const live: LiveTripData = {
			routeId: "R1",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 2,
					stopId: "S2",
					arrivalDelaySec: 30,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
				{
					sequence: 3,
					stopId: "S3",
					arrivalDelaySec: 45,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const result = mergeTripStops("T1", scheduledFour, live, stops)!;
		expect(result.stops[0]?.isCurrent).toBe(false);
		expect(result.stops[1]?.isCurrent).toBe(true);
		expect(result.stops[2]?.isCurrent).toBe(false);
		expect(result.stops[3]?.isCurrent).toBe(false);
	});

	test("no isCurrent when there are no live updates (all delays null)", () => {
		const result = mergeTripStops("T1", scheduledFour, undefined, stops)!;
		for (const s of result.stops) {
			expect(s.isCurrent).toBe(false);
			expect(s.arrivalDelaySec).toBeNull();
			expect(s.expectedArrivalSec).toBeNull();
		}
		expect(result.routeId).toBe("");
		expect(result.directionId).toBe(0);
	});

	test("fills expected arrivals from GPS-inferred delay when live updates have no delays", () => {
		const live: LiveTripData = {
			routeId: "R1",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 3,
					stopId: "S3",
					arrivalDelaySec: null,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const result = mergeTripStops("T1", scheduledFour, live, stops, null, {
			fromSequence: 2,
			delaySec: 180,
		})!;
		expect(result.stops[0]?.arrivalDelaySec).toBeNull();
		expect(result.stops[0]?.expectedArrivalSec).toBeNull();
		expect(result.stops[1]?.arrivalDelaySec).toBe(180);
		expect(result.stops[1]?.expectedArrivalSec).toBe(1280);
		expect(result.stops[2]?.arrivalDelaySec).toBe(180);
		expect(result.stops[2]?.expectedArrivalSec).toBe(1380);
		expect(result.stops[3]?.arrivalDelaySec).toBe(180);
		expect(result.stops[3]?.expectedArrivalSec).toBe(1480);
	});

	test("scheduled stopId wins over live stopId when sequences match", () => {
		const live: LiveTripData = {
			routeId: "R1",
			directionId: 0,
			stopTimeUpdates: [
				// Live reports a different stopId at sequence 2
				{
					sequence: 2,
					stopId: "X_LIVE",
					arrivalDelaySec: 60,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const result = mergeTripStops("T1", scheduledFour, live, stops)!;
		expect(result.stops[1]?.stopId).toBe("S2");
		expect(result.stops[1]?.name).toBe("Stop Two");
		expect(result.stops[1]?.lat).toBe(53.2);
	});

	test("falls back to live-only path when scheduledRows is empty", () => {
		const live: LiveTripData = {
			routeId: "R7",
			directionId: 1,
			stopTimeUpdates: [
				{
					sequence: 2,
					stopId: "S2",
					arrivalDelaySec: 30,
					departureDelaySec: 30,
					scheduleRelationship: "SCHEDULED",
				},
				{
					sequence: 1,
					stopId: "S1",
					arrivalDelaySec: 0,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const result = mergeTripStops("T1", [], live, stops)!;
		// Sorted by sequence in the fallback branch
		expect(result.stops.map((s) => s.sequence)).toEqual([1, 2]);
		// All scheduled fields are null in the fallback shape
		for (const s of result.stops) {
			expect(s.scheduledArrivalSec).toBeNull();
			expect(s.expectedArrivalSec).toBeNull();
		}
		// First stop in the original (unsorted) live order is marked current
		// The current implementation marks i === 0 BEFORE sorting,
		// so the stop that was first in the live array is current.
		const current = result.stops.find((s) => s.isCurrent);
		expect(current?.stopId).toBe("S2");
		expect(result.routeId).toBe("R7");
		expect(result.directionId).toBe(1);
	});

	test("uses live stopId as name when stops dict has no entry (fallback path)", () => {
		const live: LiveTripData = {
			routeId: "R1",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 1,
					stopId: "UNKNOWN",
					arrivalDelaySec: null,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const result = mergeTripStops("T1", [], live, stops)!;
		expect(result.stops[0]?.name).toBe("UNKNOWN");
		expect(result.stops[0]?.lat).toBe(0);
		expect(result.stops[0]?.lng).toBe(0);
	});
});

describe("getBusRouteShape", () => {
	test("matches shortName case-insensitively", () => {
		const upper = getBusRouteShape("dublinbus", "C1");
		const lower = getBusRouteShape("dublinbus", "c1");
		expect(upper).not.toBeNull();
		expect(lower).not.toBeNull();
		expect(lower).toEqual(upper);
	});

	test("returns null for an unknown shortName", () => {
		expect(getBusRouteShape("dublinbus", "NOPE_999")).toBeNull();
	});
});

describe("searchBusStops", () => {
	test("rehydrates an exact stop id without leaking index-only fields", () => {
		const results = searchBusStops("dublinbus", "822008203");

		expect(results[0]).toEqual({
			id: "822008203",
			name: "Visitor Centre",
			code: "8203",
			lat: 53.36469,
			lng: -6.33167,
			operator: "dublinbus",
		});
		expect(results[0]).not.toHaveProperty("nameLower");
	});

	test("matches public stop codes exactly before prefix matches", () => {
		const results = searchBusStops("dublinbus", "8203");

		expect(results[0]).toMatchObject({
			id: "822008203",
			name: "Visitor Centre",
			code: "8203",
			operator: "dublinbus",
		});
		expect(
			results.every((r) => r.code === "8203" || r.code.startsWith("8203")),
		).toBe(true);
	});

	test("matches stop names case-insensitively", () => {
		const results = searchBusStops("dublinbus", "abbey");

		expect(results[0]).toMatchObject({
			id: "8220DB000289",
			name: "Abbey St",
			code: "289",
			operator: "dublinbus",
		});
	});

	test("does not return duplicate stop ids", () => {
		const results = searchBusStops("dublinbus", "82");
		const ids = results.map((r) => r.id);

		expect(new Set(ids).size).toBe(ids.length);
	});
});

describe("getAllBusStops", () => {
	test("returns map-ready stops from every operator without private index fields", () => {
		const results = getAllBusStops();

		expect(results.length).toBeGreaterThan(10_000);
		expect(new Set(results.map((stop) => stop.operator))).toEqual(
			new Set(["dublinbus", "buseireann", "goahead"]),
		);
		expect(results[0]).toMatchObject({
			id: expect.any(String),
			name: expect.any(String),
			code: expect.any(String),
			lat: expect.any(Number),
			lng: expect.any(Number),
			operator: expect.any(String),
		});
		expect(results[0]).not.toHaveProperty("nameLower");
	});

	test("reuses the immutable schedule snapshot between requests", () => {
		expect(getAllBusStops()).toBe(getAllBusStops());
	});
});

describe("getGtfsrHealthSnapshot", () => {
	test("returns safe operational metadata without requiring live NTA data", async () => {
		const health = await getGtfsrHealthSnapshot();

		expect(health.backgroundPollingStarted).toBe(false);
		expect(health.nta.vehicles.count).toBe(0);
		expect(health.nta.vehicles.ageSec).toBeNull();
		expect(health.nta.vehicles.intervalMs).toBeGreaterThan(0);
		expect(health.nta.tripUpdates.count).toBe(0);
		expect(health.nta.tripUpdates.ageSec).toBeNull();
		expect(health.nta.tripUpdates.intervalMs).toBeGreaterThan(0);
		expect(Object.keys(health.db).sort()).toEqual([
			"buseireann",
			"dublinbus",
			"goahead",
		]);
		for (const status of Object.values(health.db)) {
			expect(["connected", "available", "missing", "error"]).toContain(
				status.status,
			);
		}
	});
});

describe("realtime cache request path", () => {
	const originalFetch = globalThis.fetch;
	const originalDate = globalThis.Date;
	const originalSetTimeout = globalThis.setTimeout;
	const originalClearTimeout = globalThis.clearTimeout;
	const originalApiKey = process.env.NTA_API_KEY;

	function pendingFetch() {
		const resolvers: Array<(response: Response) => void> = [];
		const calls: string[] = [];
		const fetch = ((input: RequestInfo | URL) => {
			calls.push(typeof input === "string" ? input : input.toString());
			return new Promise<Response>((resolve) => {
				resolvers.push(resolve);
			});
		}) as typeof globalThis.fetch;
		return {
			calls,
			fetch,
			resolveOne: (index: number, response: Response) =>
				resolvers[index]?.(response),
			resolveAll: (responseFactory = () => Response.json({ entity: [] })) =>
				resolvers.splice(0).forEach((resolve) => resolve(responseFactory())),
		};
	}

	function manualTimers() {
		const timers: Array<() => void> = [];
		return {
			setTimeout: ((callback: () => void) => {
				timers.push(callback);
				return { unref() {} };
			}) as unknown as typeof setTimeout,
			clearTimeout: (() => {}) as typeof clearTimeout,
			runNext: () => timers.shift()?.(),
		};
	}

	async function flushMicrotasks(): Promise<void> {
		for (let i = 0; i < 5; i++) await Promise.resolve();
	}

	function tripUpdateForTest(): LiveTripData & { tripId: string } {
		return {
			tripId: "T1",
			routeId: dublin38A,
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 1,
					stopId: "S1",
					arrivalDelaySec: 60,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
	}

	function vehicleResponse(label: string, lat: number): Response {
		return Response.json({
			entity: [
				{
					vehicle: {
						trip: {
							trip_id: `trip-${label}`,
							route_id: dublin38A,
							direction_id: 0,
						},
						position: { latitude: lat, longitude: -6.26 },
						vehicle: { label },
						timestamp: 1,
					},
				},
			],
		});
	}

	function tripUpdatesResponse(tripIds: string[]): Response {
		return Response.json({
			entity: tripIds.map((tripId) => ({
				trip_update: {
					trip: { trip_id: tripId, route_id: dublin38A, direction_id: 0 },
					stop_time_update: [
						{
							stop_sequence: 1,
							stop_id: "S1",
							arrival: { delay: 60 },
							schedule_relationship: "SCHEDULED",
						},
					],
				},
			})),
		});
	}

	async function expectSettlesQuickly<T>(promise: Promise<T>): Promise<T> {
		let timeoutId: ReturnType<typeof setTimeout> | undefined;
		const timeout = new Promise<"timeout">((resolve) => {
			timeoutId = setTimeout(() => resolve("timeout"), 200);
		});
		try {
			const result = await Promise.race([promise, timeout]);
			expect(result).not.toBe("timeout");
			return result as T;
		} finally {
			if (timeoutId !== undefined) clearTimeout(timeoutId);
		}
	}

	function mockServiceHourClock(): void {
		const fixedMs = originalDate.parse("2026-05-09T12:00:00+01:00");
		mockClock(fixedMs);
	}

	function mockOffHoursClock(): void {
		const fixedMs = originalDate.parse("2026-05-09T01:00:00+01:00");
		mockClock(fixedMs);
	}

	function mockClock(fixedMs: number): void {
		mockMutableClock(() => fixedMs);
	}

	function mockMutableClock(nowMs: () => number): void {
		globalThis.Date = class extends originalDate {
			constructor(...args: any[]) {
				if (args.length > 0) super(args[0]);
				else super(nowMs());
			}

			static override now() {
				return nowMs();
			}
		} as DateConstructor;
	}

	test("delay-only overnight updates stay expired after a feed gap and a cold start", async () => {
		let now = originalDate.parse("2026-12-01T06:16:00Z");
		mockMutableClock(() => now);
		process.env.NTA_API_KEY = "test-key";
		let tripIds = ["T1"];
		globalThis.fetch = Object.assign(
			async () => tripUpdatesResponse(tripIds),
			originalFetch,
		);
		const scheduledEnd = 30 * 3600;

		function expectCandidate(keep: boolean) {
			const update = getCachedTripUpdates().get("T1");
			expect(update?.firstObservation?.day).toBe(parseServiceDay("20261201"));
			const end = scheduledEnd + tripEndDelay(update);
			const tripTime = tripClockSeconds(
				createTripClock(),
				scheduledEnd,
				update?.serviceDay,
				end,
				update?.firstObservation,
			);
			expect(shouldConsiderStopArrivalTrip(update, false, end, tripTime)).toBe(
				keep,
			);
		}

		await refreshTripUpdatesIfDue();
		// The fixture is a minute late and its 15-minute buffer is still open.
		expectCandidate(true);

		now += 120_000;
		tripIds = [];
		await refreshTripUpdatesIfDue();
		expect(getCachedTripUpdates().has("T1")).toBe(false);

		now = originalDate.parse("2026-12-01T06:46:00Z");
		tripIds = ["T1"];
		await refreshTripUpdatesIfDue();
		expectCandidate(false);

		__testing.resetRealtimeState();
		await refreshTripUpdatesIfDue();
		expectCandidate(false);

		now = originalDate.parse("2026-12-01T18:31:00Z");
		await refreshTripUpdatesIfDue();
		expectCandidate(false);
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		globalThis.Date = originalDate;
		globalThis.setTimeout = originalSetTimeout;
		globalThis.clearTimeout = originalClearTimeout;
		if (originalApiKey === undefined) delete process.env.NTA_API_KEY;
		else process.env.NTA_API_KEY = originalApiKey;
		__testing.resetRealtimeState();
	});

	test("returns stale vehicle cache without awaiting a slow NTA refresh", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const slowFetch = pendingFetch();
		globalThis.fetch = slowFetch.fetch;
		const cachedVehicle: GtfsVehiclePosition = {
			tripId: "T1",
			routeId: dublin38A,
			lat: 53.35,
			lng: -6.26,
			bearing: null,
			speed: null,
			timestamp: 1,
			label: "Bus 1",
			directionId: 0,
		};
		__testing.seedRealtimeState({
			vehicles: [cachedVehicle],
			tripUpdates: new Map(),
			lastVehicleCallMs: 0,
			lastTripUpdateCallMs: Date.now(),
		});

		const vehicles = await expectSettlesQuickly(getAllBusVehicles("dublinbus"));
		slowFetch.resolveAll();

		expect(vehicles).toHaveLength(1);
		expect(vehicles[0]?.tripId).toBe("T1");
		expect(vehicles[0]?.routeShortName).toBe("38A");
		expect(slowFetch.calls).toHaveLength(1);
	});

	test("returns all operators' buses from the shared vehicle cache", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const slowFetch = pendingFetch();
		globalThis.fetch = slowFetch.fetch;
		__testing.seedRealtimeState({
			vehicles: [
				{
					tripId: "DUB-1",
					routeId: dublin1,
					lat: 53.35,
					lng: -6.26,
					bearing: null,
					speed: null,
					timestamp: 1,
					label: "Dublin Bus 1",
					directionId: 0,
				},
				{
					tripId: "BE-100",
					routeId: eireann100,
					lat: 53.71,
					lng: -6.35,
					bearing: null,
					speed: null,
					timestamp: 1,
					label: "Bus Eireann 100",
					directionId: 0,
				},
			],
			tripUpdates: new Map(),
			lastVehicleCallMs: 0,
			lastTripUpdateCallMs: Date.now(),
		});

		const vehicles = await expectSettlesQuickly(getAllOperatorsBusVehicles());
		slowFetch.resolveAll();

		expect(vehicles.map((v) => [v.operator, v.routeShortName])).toEqual([
			["dublinbus", "1"],
			["buseireann", "100"],
		]);
		expect(slowFetch.calls).toHaveLength(1);
	});

	test("filters all operators' buses to the requested bounds", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const slowFetch = pendingFetch();
		globalThis.fetch = slowFetch.fetch;
		__testing.seedRealtimeState({
			vehicles: [
				{
					tripId: "DUB-1",
					routeId: dublin1,
					lat: 53.35,
					lng: -6.26,
					bearing: null,
					speed: null,
					timestamp: 1,
					label: "Dublin Bus 1",
					directionId: 0,
				},
				{
					tripId: "BE-100",
					routeId: eireann100,
					lat: 53.71,
					lng: -6.35,
					bearing: null,
					speed: null,
					timestamp: 1,
					label: "Bus Eireann 100",
					directionId: 0,
				},
			],
			tripUpdates: new Map(),
			lastVehicleCallMs: 0,
			lastTripUpdateCallMs: Date.now(),
		});

		const vehicles = await expectSettlesQuickly(
			getAllOperatorsBusVehicles({
				north: 53.4,
				south: 53.3,
				east: -6.2,
				west: -6.3,
			}),
		);
		slowFetch.resolveAll();

		expect(vehicles.map((v) => v.tripId)).toEqual(["DUB-1"]);
		expect(slowFetch.calls).toHaveLength(1);
	});

	test("keeps a focused bus even when it is outside requested bounds", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const slowFetch = pendingFetch();
		globalThis.fetch = slowFetch.fetch;
		__testing.seedRealtimeState({
			vehicles: [
				{
					tripId: "DUB-1",
					routeId: dublin1,
					lat: 53.35,
					lng: -6.26,
					bearing: null,
					speed: null,
					timestamp: 1,
					label: "Dublin Bus 1",
					directionId: 0,
				},
				{
					tripId: "BE-100",
					routeId: eireann100,
					lat: 53.71,
					lng: -6.35,
					bearing: null,
					speed: null,
					timestamp: 1,
					label: "Bus Eireann 100",
					directionId: 0,
				},
			],
			tripUpdates: new Map(),
			lastVehicleCallMs: 0,
			lastTripUpdateCallMs: Date.now(),
		});

		const vehicles = await expectSettlesQuickly(
			getAllOperatorsBusVehicles(
				{
					north: 53.4,
					south: 53.3,
					east: -6.2,
					west: -6.3,
				},
				["BE-100"],
			),
		);
		slowFetch.resolveAll();

		expect(vehicles.map((v) => v.tripId)).toEqual(["DUB-1", "BE-100"]);
		expect(slowFetch.calls).toHaveLength(1);
	});

	test("returns an empty list quickly on cold cache instead of waiting for NTA", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const slowFetch = pendingFetch();
		globalThis.fetch = slowFetch.fetch;
		__testing.resetRealtimeState();

		const vehicles = await expectSettlesQuickly(getAllBusVehicles("dublinbus"));
		slowFetch.resolveAll();

		expect(vehicles).toEqual([]);
		expect(slowFetch.calls).toHaveLength(2);
	});

	test("keeps serving stale vehicle cache when the background refresh later gets 429", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const slowFetch = pendingFetch();
		globalThis.fetch = slowFetch.fetch;
		const cachedVehicle: GtfsVehiclePosition = {
			tripId: "T1",
			routeId: dublin38A,
			lat: 53.35,
			lng: -6.26,
			bearing: null,
			speed: null,
			timestamp: 1,
			label: "Bus 1",
			directionId: 0,
		};
		__testing.seedRealtimeState({
			vehicles: [cachedVehicle],
			tripUpdates: new Map(),
			vehicleUpdatedAtMs: Date.now() - 151_000,
			lastVehicleCallMs: 0,
			lastTripUpdateCallMs: Date.now(),
		});

		const vehicles = await expectSettlesQuickly(getAllBusVehicles("dublinbus"));
		slowFetch.resolveAll(
			() => new Response("Too Many Requests", { status: 429 }),
		);

		expect(vehicles).toHaveLength(1);
		expect(vehicles[0]?.tripId).toBe("T1");
		expect(slowFetch.calls).toHaveLength(1);
		expect(slowFetch.calls[0]).toContain("/Vehicles");
	});

	test("does not block cold vehicle requests when upstream hangs until timeout", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const hangingFetch = pendingFetch();
		globalThis.fetch = hangingFetch.fetch;
		__testing.seedRealtimeState({
			tripUpdates: new Map(),
			lastTripUpdateCallMs: Date.now(),
		});

		const vehicles = await expectSettlesQuickly(getAllBusVehicles("dublinbus"));

		expect(vehicles).toEqual([]);
		expect(hangingFetch.calls).toHaveLength(1);
		expect(hangingFetch.calls[0]).toContain("/Vehicles");
	});

	test("vehicle watchdog unblocks polling and ignores late stale responses", async () => {
		let now = originalDate.parse("2026-05-09T12:00:00+01:00");
		mockMutableClock(() => now);
		const timers = manualTimers();
		globalThis.setTimeout = timers.setTimeout;
		globalThis.clearTimeout = timers.clearTimeout;
		process.env.NTA_API_KEY = "test-key";
		const hangingFetch = pendingFetch();
		globalThis.fetch = hangingFetch.fetch;
		__testing.seedRealtimeState({ tripUpdates: new Map() });

		getGtfsrVehiclePositions();
		expect(hangingFetch.calls).toHaveLength(1);

		timers.runNext();
		await flushMicrotasks();
		now += 36_000;
		getGtfsrVehiclePositions();
		expect(hangingFetch.calls).toHaveLength(2);

		hangingFetch.resolveOne(1, vehicleResponse("newer", 53.35));
		await flushMicrotasks();
		expect(getGtfsrVehiclePositions()[0]?.label).toBe("newer");

		hangingFetch.resolveOne(0, vehicleResponse("older", 53.36));
		await flushMicrotasks();
		expect(getGtfsrVehiclePositions()[0]?.label).toBe("newer");
	});

	test("returns null quickly on cold TripUpdates cache instead of waiting for NTA", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const slowFetch = pendingFetch();
		globalThis.fetch = slowFetch.fetch;
		__testing.resetRealtimeState();

		const trip = await expectSettlesQuickly(getBusTripStops("dublinbus", "T1"));
		slowFetch.resolveAll();

		expect(trip).toBeNull();
		expect(slowFetch.calls).toHaveLength(1);
		expect(slowFetch.calls[0]).toContain("/TripUpdates");
	});

	test("returns stale TripUpdates cache without awaiting a slow refresh", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const slowFetch = pendingFetch();
		globalThis.fetch = slowFetch.fetch;
		__testing.seedRealtimeState({
			tripUpdates: new Map([["T1", tripUpdateForTest()]]),
			tripUpdateUpdatedAtMs: Date.now() - 301_000,
			lastTripUpdateCallMs: 0,
		});

		const trip = await expectSettlesQuickly(getBusTripStops("dublinbus", "T1"));
		slowFetch.resolveAll();

		expect(trip?.tripId).toBe("T1");
		expect(trip?.stops).toHaveLength(1);
		expect(slowFetch.calls).toHaveLength(1);
		expect(slowFetch.calls[0]).toContain("/TripUpdates");
	});

	test("keeps serving stale TripUpdates when the background refresh later gets 429", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const slowFetch = pendingFetch();
		globalThis.fetch = slowFetch.fetch;
		__testing.seedRealtimeState({
			tripUpdates: new Map([["T1", tripUpdateForTest()]]),
			tripUpdateUpdatedAtMs: Date.now() - 301_000,
			lastTripUpdateCallMs: 0,
		});

		const trip = await expectSettlesQuickly(getBusTripStops("dublinbus", "T1"));
		slowFetch.resolveAll(
			() => new Response("Too Many Requests", { status: 429 }),
		);

		expect(trip?.tripId).toBe("T1");
		expect(slowFetch.calls).toHaveLength(1);
		expect(slowFetch.calls[0]).toContain("/TripUpdates");
	});

	test("does not block cold TripUpdates requests when upstream hangs until timeout", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const hangingFetch = pendingFetch();
		globalThis.fetch = hangingFetch.fetch;
		__testing.resetRealtimeState();

		const trip = await expectSettlesQuickly(getBusTripStops("dublinbus", "T1"));

		expect(trip).toBeNull();
		expect(hangingFetch.calls).toHaveLength(1);
		expect(hangingFetch.calls[0]).toContain("/TripUpdates");
	});

	test("TripUpdates watchdog unblocks polling and ignores late stale responses", async () => {
		let now = originalDate.parse("2026-05-09T12:00:00+01:00");
		mockMutableClock(() => now);
		const timers = manualTimers();
		globalThis.setTimeout = timers.setTimeout;
		globalThis.clearTimeout = timers.clearTimeout;
		process.env.NTA_API_KEY = "test-key";
		const hangingFetch = pendingFetch();
		globalThis.fetch = hangingFetch.fetch;
		__testing.resetRealtimeState();

		await getBusTripStops("dublinbus", "T1");
		expect(hangingFetch.calls).toHaveLength(1);

		timers.runNext();
		await flushMicrotasks();
		now += 76_000;
		await getBusTripStops("dublinbus", "T1");
		expect(hangingFetch.calls).toHaveLength(2);

		hangingFetch.resolveOne(1, tripUpdatesResponse(["newer-1", "newer-2"]));
		await flushMicrotasks();
		expect((await getGtfsrHealthSnapshot()).nta.tripUpdates.count).toBe(2);

		hangingFetch.resolveOne(0, tripUpdatesResponse(["older"]));
		await flushMicrotasks();
		expect((await getGtfsrHealthSnapshot()).nta.tripUpdates.count).toBe(2);
	});

	test("does not serve stale vehicles outside bus service hours", () => {
		mockOffHoursClock();
		__testing.seedRealtimeState({
			vehicles: [
				{
					tripId: "T1",
					routeId: dublin38A,
					lat: 53.35,
					lng: -6.26,
					bearing: null,
					speed: null,
					timestamp: 1,
					label: "Bus 1",
					directionId: 0,
				},
			],
		});

		expect(getGtfsrVehiclePositions()).toEqual([]);
	});

	test("preserves the provider's service dates in both realtime feeds", async () => {
		mockServiceHourClock();
		process.env.NTA_API_KEY = "test-key";
		const upstream = pendingFetch();
		globalThis.fetch = upstream.fetch;
		getGtfsrVehiclePositions();
		getCachedTripUpdates({ refreshIfStale: true });
		const trip = { trip_id: "T1", route_id: dublin38A, start_date: "20260510" };
		upstream.resolveOne(
			0,
			Response.json({
				entity: [
					{
						vehicle: { trip, position: { latitude: 53.35, longitude: -6.26 } },
					},
				],
			}),
		);
		upstream.resolveOne(
			1,
			Response.json({ entity: [{ trip_update: { trip } }] }),
		);
		await flushMicrotasks();
		const serviceDay = Date.UTC(2026, 4, 10) / 1000;
		expect(getGtfsrVehiclePositions()[0]?.serviceDay).toBe(serviceDay);
		expect(getCachedTripUpdates().get("T1")?.serviceDay).toBe(serviceDay);
	});

	test("does not serve stale TripUpdates outside bus service hours", async () => {
		mockOffHoursClock();
		__testing.seedRealtimeState({
			tripUpdates: new Map([
				[
					"T1",
					{
						tripId: "T1",
						routeId: dublin38A,
						directionId: 0,
						stopTimeUpdates: [
							{
								sequence: 1,
								stopId: "S1",
								arrivalDelaySec: 60,
								departureDelaySec: null,
								scheduleRelationship: "SCHEDULED",
							},
						],
					},
				],
			]),
		});

		await expect(getBusTripStops("dublinbus", "T1")).resolves.toBeNull();
		expect(getTripUpdateCacheMeta().count).toBe(1);
	});

	test("reports vehicle realtime health as stale when the vehicle cache ages out", () => {
		mockServiceHourClock();
		const now = Date.now();
		__testing.seedRealtimeState({
			vehicles: [],
			tripUpdates: new Map(),
			vehicleUpdatedAtMs: now - 151_000,
			tripUpdateUpdatedAtMs: now - 30_000,
		});

		expect(getBusVehicleRealtimeHealth(now)).toEqual({
			status: "stale",
			ageSec: 151,
		});
	});

	test("keeps vehicle realtime health ok when vehicles are fresh but TripUpdates are cold", () => {
		mockServiceHourClock();
		const now = Date.now();
		__testing.seedRealtimeState({
			vehicles: [],
			vehicleUpdatedAtMs: now - 20_000,
		});

		expect(getBusVehicleRealtimeHealth(now)).toEqual({
			status: "ok",
			ageSec: 20,
		});
	});

	test("reports trip update realtime health as unavailable on cold cache", () => {
		mockServiceHourClock();
		__testing.resetRealtimeState();

		expect(getBusTripUpdateRealtimeHealth(Date.now())).toEqual({
			status: "unavailable",
			ageSec: null,
		});
	});
});

function winterClockAt(seconds: number) {
	return createTripClock(new Date(Date.UTC(2026, 0, 2, 0, 0, seconds)));
}

describe("decideStopArrival", () => {
	// Reusable fixture: a 12-stop trip where the user's stop is sequence 8.
	// Stops are spaced ~0.001° apart (~110 m) along a NW->SE diagonal so
	// closest-stop matching has unambiguous winners.
	const tripStopCoords = Array.from({ length: 12 }, (_, i) => ({
		sequence: i + 1,
		lat: 53.35 + i * 0.001,
		lng: -6.27 + i * 0.001,
		arrivalSec: 71_760 + i * 60,
	}));
	const userRow = { stop_sequence: 8, arrival_sec: 72_240 }; // 20:04
	const nowSec = 72_540; // 20:09 — sched already past

	function liveWithFutureStopsOnly(): LiveTripData {
		return {
			routeId: "R38",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 10,
					stopId: "T10",
					arrivalDelaySec: 0,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
				{
					sequence: 11,
					stopId: "T11",
					arrivalDelaySec: 0,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
	}

	for (const hasGps of [false, true]) {
		test(`excludes an explicitly skipped stop with GPS=${hasGps}`, () => {
			const live: LiveTripData = {
				routeId: "R39A",
				directionId: 1,
				stopTimeUpdates: [
					{
						sequence: 8,
						stopId: "T8",
						arrivalDelaySec: null,
						departureDelaySec: null,
						scheduleRelationship: "SKIPPED",
					},
				],
			};
			const vehicle = hasGps ? tripStopCoords[6]! : null;
			expect(
				decideStopArrival(userRow, live, vehicle, tripStopCoords, nowSec),
			).toEqual({ keep: false });
		});
	}

	for (const skippedSequence of [7, 9]) {
		test(`keeps a served stop when only sequence ${skippedSequence} is skipped`, () => {
			const live: LiveTripData = {
				routeId: "R39A",
				directionId: 1,
				stopTimeUpdates: [
					{
						sequence: skippedSequence,
						stopId: `T${skippedSequence}`,
						arrivalDelaySec: null,
						departureDelaySec: null,
						scheduleRelationship: "SKIPPED",
					},
					{
						sequence: 8,
						stopId: "T8",
						arrivalDelaySec: 600,
						departureDelaySec: null,
						scheduleRelationship: "SCHEDULED",
					},
				],
			};
			expect(decideStopArrival(userRow, live, null, [], nowSec)).toMatchObject({
				keep: true,
				etaSec: 300,
			});
		});
	}

	test("the bug: NTA stops 4-9 dropped, GPS shows bus still upstream → keep with Due", () => {
		// Vehicle GPS sits exactly on sequence 8 — closest match is the user's stop.
		const vehicle = {
			lat: tripStopCoords[7]!.lat,
			lng: tripStopCoords[7]!.lng,
		};
		const result = decideStopArrival(
			userRow,
			liveWithFutureStopsOnly(),
			vehicle,
			tripStopCoords,
			nowSec,
		);
		expect(result.keep).toBe(true);
		if (!result.keep) return;
		expect(result.etaSec).toBe(0); // clamped to "Due"
		expect(result.delaySec).toBe(0);
		expect(result.vehicleSeq).toBe(8);
	});

	test("vehicle GPS confirms bus genuinely past user's stop → drop", () => {
		const vehicle = {
			lat: tripStopCoords[10]!.lat,
			lng: tripStopCoords[10]!.lng,
		};
		const result = decideStopArrival(
			userRow,
			liveWithFutureStopsOnly(),
			vehicle,
			tripStopCoords,
			nowSec,
		);
		expect(result.keep).toBe(false);
	});

	test("no GPS + NTA says past → fall back to NTA filter, drop", () => {
		const result = decideStopArrival(
			userRow,
			liveWithFutureStopsOnly(),
			null,
			[],
			nowSec,
		);
		expect(result.keep).toBe(false);
	});

	test("no GPS + NTA seq matches user's stop but ETA already negative → drop", () => {
		const live: LiveTripData = {
			routeId: "R38",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 8,
					stopId: "T8",
					arrivalDelaySec: 60,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
				{
					sequence: 9,
					stopId: "T9",
					arrivalDelaySec: 60,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		// sched 20:04 + 60s delay = 20:05, now = 20:09 → still negative ETA
		// No GPS to override, so this would normally drop.
		const result = decideStopArrival(userRow, live, null, [], nowSec);
		expect(result.keep).toBe(false);
	});

	test("no GPS + sched in future → keep with computed ETA and delay", () => {
		const futureRow = { stop_sequence: 8, arrival_sec: 73_200 }; // 20:20
		const live: LiveTripData = {
			routeId: "R38",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 7,
					stopId: "T7",
					arrivalDelaySec: 120,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
				{
					sequence: 9,
					stopId: "T9",
					arrivalDelaySec: 120,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const result = decideStopArrival(futureRow, live, null, [], nowSec);
		expect(result.keep).toBe(true);
		if (!result.keep) return;
		expect(result.delaySec).toBe(120); // backward-propagated from stop 7
		expect(result.etaSec).toBe(73_200 + 120 - nowSec); // 780s = 13min
	});

	test("GPS upstream + sched in future → keep with normal ETA, no clamp", () => {
		const futureRow = { stop_sequence: 8, arrival_sec: 73_200 };
		const vehicle = {
			lat: tripStopCoords[5]!.lat,
			lng: tripStopCoords[5]!.lng,
		}; // at stop 6
		const result = decideStopArrival(
			futureRow,
			liveWithFutureStopsOnly(),
			vehicle,
			tripStopCoords,
			nowSec,
		);
		expect(result.keep).toBe(true);
		if (!result.keep) return;
		expect(result.etaSec).toBeGreaterThan(0);
		expect(result.vehicleSeq).toBe(6);
	});

	test("GPS upstream + no NTA delay infers ETA from current scheduled stop", () => {
		const live: LiveTripData = {
			routeId: "R38",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 10,
					stopId: "T10",
					arrivalDelaySec: null,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
				{
					sequence: 11,
					stopId: "T11",
					arrivalDelaySec: null,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const vehicle = {
			lat: tripStopCoords[5]!.lat,
			lng: tripStopCoords[5]!.lng,
		}; // at stop 6
		const result = decideStopArrival(
			userRow,
			live,
			vehicle,
			tripStopCoords,
			nowSec,
		);
		expect(result.keep).toBe(true);
		if (!result.keep) return;
		expect(result.vehicleSeq).toBe(6);
		expect(result.etaSource).toBe("gps-inferred");
		expect(result.delaySec).toBe(nowSec - tripStopCoords[5]!.arrivalSec!);
		expect(result.etaSec).toBe(
			userRow.arrival_sec - tripStopCoords[5]!.arrivalSec!,
		);
	});

	test("GPS at user's stop (sequence equal) → keep, treats as upstream", () => {
		const vehicle = {
			lat: tripStopCoords[7]!.lat,
			lng: tripStopCoords[7]!.lng,
		};
		const result = decideStopArrival(
			userRow,
			liveWithFutureStopsOnly(),
			vehicle,
			tripStopCoords,
			nowSec,
		);
		expect(result.keep).toBe(true);
		if (!result.keep) return;
		expect(result.vehicleSeq).toBe(8);
	});

	test("vehicle present but tripStopCoords empty → falls back to NTA filter", () => {
		const vehicle = { lat: 53.355, lng: -6.265 };
		// Empty coords means we couldn't compute a vehicleSeq — should NOT incorrectly keep.
		// NTA's first stopTimeUpdate is at sequence 10 > 8 → fall back filter drops.
		const result = decideStopArrival(
			userRow,
			liveWithFutureStopsOnly(),
			vehicle,
			[],
			nowSec,
		);
		expect(result.keep).toBe(false);
	});

	test("backward delay propagation wins over forward", () => {
		// Bus has explicit delay at stop 6 (prior) AND at stop 11 (future).
		// For row at stop 8, we should inherit stop 6's delay, not stop 11's.
		const futureRow = { stop_sequence: 8, arrival_sec: 73_200 };
		const live: LiveTripData = {
			routeId: "R38",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 6,
					stopId: "T6",
					arrivalDelaySec: 180,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
				{
					sequence: 11,
					stopId: "T11",
					arrivalDelaySec: 30,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const result = decideStopArrival(futureRow, live, null, [], nowSec);
		expect(result.keep).toBe(true);
		if (!result.keep) return;
		expect(result.delaySec).toBe(180);
	});

	test("delay propagation is stable when NTA stopTimeUpdates arrive out of order", () => {
		const futureRow = { stop_sequence: 8, arrival_sec: 73_200 };
		const live: LiveTripData = {
			routeId: "R38",
			directionId: 0,
			stopTimeUpdates: [
				{
					sequence: 11,
					stopId: "T11",
					arrivalDelaySec: 30,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
				{
					sequence: 6,
					stopId: "T6",
					arrivalDelaySec: 180,
					departureDelaySec: null,
					scheduleRelationship: "SCHEDULED",
				},
			],
		};
		const result = decideStopArrival(futureRow, live, null, [], nowSec);
		expect(result.keep).toBe(true);
		if (!result.keep) return;
		expect(result.delaySec).toBe(180);
	});

	test("missing TripUpdate + GPS upstream → keep from schedule and GPS delay", () => {
		const vehicle = {
			lat: tripStopCoords[5]!.lat,
			lng: tripStopCoords[5]!.lng,
		};
		const result = decideScheduleVehicleArrival(
			userRow,
			vehicle,
			tripStopCoords,
			nowSec,
		);

		expect(result.keep).toBe(true);
		if (!result.keep) return;
		expect(result.vehicleSeq).toBe(6);
		expect(result.etaSource).toBe("gps-inferred");
		expect(result.delaySec).toBe(nowSec - tripStopCoords[5]!.arrivalSec!);
		expect(result.etaSec).toBe(
			userRow.arrival_sec - tripStopCoords[5]!.arrivalSec!,
		);
	});

	test("missing TripUpdate + GPS past user's stop → drop", () => {
		const vehicle = {
			lat: tripStopCoords[9]!.lat,
			lng: tripStopCoords[9]!.lng,
		};
		const result = decideScheduleVehicleArrival(
			userRow,
			vehicle,
			tripStopCoords,
			nowSec,
		);

		expect(result.keep).toBe(false);
	});

	test("missing TripUpdate + no GPS → drop", () => {
		const result = decideScheduleVehicleArrival(
			userRow,
			null,
			tripStopCoords,
			nowSec,
		);

		expect(result.keep).toBe(false);
	});

	test("GPS-only trips remain candidates without TripUpdate end-delay data", () => {
		expect(shouldConsiderStopArrivalTrip(undefined, true, null, nowSec)).toBe(
			true,
		);
	});

	test("trips with neither TripUpdate nor GPS are not candidates", () => {
		expect(shouldConsiderStopArrivalTrip(undefined, false, null, nowSec)).toBe(
			false,
		);
	});
});

describe("getTrainRouteShape", () => {
	test("normalizes origin/destination via trim + lowercase", () => {
		const a = getTrainRouteShape("Malahide", "Greystones");
		const b = getTrainRouteShape("  malahide  ", "  GREYSTONES  ");
		expect(a).not.toBeNull();
		expect(b).not.toBeNull();
		expect(b).toEqual(a);
	});

	test("returns null for an unknown endpoint pair", () => {
		expect(getTrainRouteShape("Atlantis", "Narnia")).toBeNull();
	});
});

test("bus stop ETA counts minutes across the GTFS service day boundary", () => {
	const row = { stop_sequence: 2, arrival_sec: 25 * 3600 + 240 };
	const live = { routeId: "route", directionId: 0, stopTimeUpdates: [] };
	const nowSec = tripClockSeconds(winterClockAt(3600), row.arrival_sec);
	expect(decideStopArrival(row, live, null, [], nowSec)).toMatchObject({
		keep: true,
		etaSec: 240,
	});
	expect(
		decideScheduleVehicleArrival(
			row,
			{ lat: 53, lng: -6 },
			[{ sequence: 1, lat: 53, lng: -6, arrivalSec: 25 * 3600 - 60 }],
			nowSec,
		),
	).toMatchObject({ keep: true, etaSec: 300, delaySec: 60 });
});

test("an undated same-day evening arrival stays visible in the morning", () => {
	const clock = createTripClock(new Date("2026-12-01T05:55:00Z"));
	const live = { routeId: "route", directionId: 0, stopTimeUpdates: [] };
	expect(
		decideStopArrival(
			{ stop_sequence: 1, arrival_sec: 18 * 3600 },
			live,
			null,
			[],
			tripClockSeconds(clock, 18 * 3600),
		),
	).toMatchObject({ keep: true, etaSec: 12 * 3600 + 300 });
});

test("an absolute stop time preserves a genuine future overnight arrival", () => {
	const clock = winterClockAt(11 * 3600 + 24 * 60);
	const row = { stop_sequence: 1, arrival_sec: 23 * 3600 + 25 * 60 };
	const live: LiveTripData = {
		routeId: "route",
		directionId: 0,
		stopTimeUpdates: [
			{
				sequence: 1,
				stopId: "A",
				arrivalTime: Date.UTC(2026, 0, 2, 23, 25) / 1000,
				arrivalDelaySec: null,
				departureDelaySec: null,
				scheduleRelationship: "SCHEDULED",
			},
		],
	};
	resolveTripStopUpdates(live, [
		{ sequence: 1, stopId: "A", arrivalSec: row.arrival_sec },
	]);
	expect(live.serviceDay).toBe(parseServiceDay("20260102"));
	const tripEndSec = 24 * 3600 + 10 * 60;
	const nowSec = tripClockSeconds(clock, tripEndSec, live.serviceDay);
	expect(decideStopArrival(row, live, null, [], nowSec)).toMatchObject({
		keep: true,
		etaSec: 12 * 3600 + 60,
	});
});

test("an absolute stop time identifies a completed overnight run independently of the lookup clock", () => {
	const row = { sequence: 1, stopId: "A", arrivalSec: 30 * 3600 };
	const live: LiveTripData = {
		routeId: "route",
		directionId: 0,
		stopTimeUpdates: [
			{
				sequence: 1,
				stopId: "A",
				arrivalTime: Date.UTC(2026, 0, 2, 6, 30) / 1000,
				arrivalDelaySec: null,
				departureDelaySec: null,
				scheduleRelationship: "SCHEDULED",
			},
		],
	};
	resolveTripStopUpdates(live, [row]);
	expect(live.serviceDay).toBe(parseServiceDay("20260101"));
	expect(tripEndDelay(live)).toBe(1800);
	const clock = winterClockAt(6 * 3600 + 46 * 60);
	const end = row.arrivalSec + tripEndDelay(live);
	expect(
		shouldConsiderStopArrivalTrip(
			live,
			false,
			end,
			tripClockSeconds(clock, row.arrivalSec, live.serviceDay, end),
		),
	).toBe(false);
});

test("an undated overnight trip stays on the prior service day past its scheduled end when delayed", () => {
	const scheduledEndSec = 30 * 3600;
	const row = { stop_sequence: 1, arrival_sec: scheduledEndSec };
	const live = {
		routeId: "route",
		directionId: 0,
		stopTimeUpdates: [
			{
				sequence: 1,
				stopId: "A",
				arrivalDelaySec: 30 * 60,
				departureDelaySec: null,
				scheduleRelationship: "SCHEDULED",
			},
		],
	};
	const expectedEndSec = scheduledEndSec + tripEndDelay(live);
	for (const minute of [14, 16]) {
		const clock = winterClockAt(6 * 3600 + minute * 60);
		const nowSec = tripClockSeconds(
			clock,
			scheduledEndSec,
			undefined,
			expectedEndSec,
		);
		expect(
			shouldConsiderStopArrivalTrip(live, false, expectedEndSec, nowSec),
		).toBe(true);
		expect(decideStopArrival(row, live, null, [], nowSec)).toMatchObject({
			keep: true,
			etaSec: (30 - minute) * 60,
		});
	}
	const firstObservation = winterClockAt(6 * 3600 + 14 * 60).observation;
	for (const seconds of [6 * 3600 + 46 * 60, 18 * 3600 + 31 * 60]) {
		const nowSec = tripClockSeconds(
			winterClockAt(seconds),
			scheduledEndSec,
			undefined,
			expectedEndSec,
			firstObservation,
		);
		expect(
			shouldConsiderStopArrivalTrip(live, false, expectedEndSec, nowSec),
		).toBe(false);
		expect(decideStopArrival(row, live, null, [], nowSec)).toEqual({
			keep: false,
		});
	}
});

test("the realtime service date puts an ordinary 01:00 arrival on the next day", () => {
	const clock = createTripClock(new Date("2026-12-01T23:55:00Z"));
	const row = { stop_sequence: 1, arrival_sec: 3600 };
	const live = {
		routeId: "route",
		directionId: 0,
		stopTimeUpdates: [],
		serviceDay: parseServiceDay("20261202"),
	};
	expect(
		decideStopArrival(
			row,
			live,
			null,
			[],
			tripClockSeconds(clock, row.arrival_sec, live.serviceDay),
		),
	).toMatchObject({
		keep: true,
		etaSec: 3900,
	});
	expect(
		decideStopArrival(
			row,
			{ ...live, serviceDay: parseServiceDay("20261201") },
			null,
			[],
			tripClockSeconds(clock, row.arrival_sec, parseServiceDay("20261201")),
		),
	).toEqual({ keep: false });
});

test("the prior GTFS service day keeps its own Dublin offset across the spring clock change", () => {
	const clock = createTripClock(new Date("2026-03-29T04:05:00Z"));
	const live = {
		routeId: "route",
		directionId: 0,
		stopTimeUpdates: [],
		serviceDay: parseServiceDay("20260328"),
	};
	const row = { stop_sequence: 1, arrival_sec: 28 * 3600 + 600 };
	expect(
		decideStopArrival(
			row,
			live,
			null,
			[],
			tripClockSeconds(clock, row.arrival_sec, live.serviceDay),
		),
	).toMatchObject({
		keep: true,
		etaSec: 300,
	});
});

test("day-sized bus delays fall back without capping the scheduled wait", () => {
	const nowSec = 86400 + 15 * 60;
	const row = { stop_sequence: 2, arrival_sec: nowSec };
	const update = {
		sequence: 2,
		stopId: "B",
		arrivalDelaySec: 86400,
		departureDelaySec: null,
		scheduleRelationship: "SCHEDULED",
	};
	const live = { routeId: "R", directionId: 0, stopTimeUpdates: [update] };
	const decide = (arrival_sec: number) =>
		decideStopArrival({ ...row, arrival_sec }, live, null, [], nowSec);
	expect(decide(row.arrival_sec)).toMatchObject({
		keep: true,
		etaSec: 0,
		etaSource: "schedule",
	});
	expect(decide(row.arrival_sec + 261 * 60)).toMatchObject({
		keep: true,
		etaSec: 261 * 60,
		etaSource: "schedule",
	});
	const vehicle = { lat: 53, lng: -6 };
	expect(
		decideStopArrival(
			row,
			live,
			vehicle,
			[{ ...vehicle, sequence: 1, arrivalSec: row.arrival_sec - 180 }],
			nowSec,
		),
	).toMatchObject({ keep: true, etaSec: 180, etaSource: "gps-inferred" });
	live.stopTimeUpdates.unshift({ ...update, sequence: 1, arrivalDelaySec: 90 });
	expect(decide(row.arrival_sec)).toMatchObject({
		keep: true,
		etaSec: 90,
		etaSource: "nta",
	});
});

describe("arrival instances across service days", () => {
	const bounds = { startSec: 23 * 3600 + 40 * 60, endSec: 24 * 3600 + 10 * 60 };
	const evening = createTripClock(new Date("2026-12-01T23:50:00Z"));
	const vehicle = {
		tripId: "T1",
		routeId: "R1",
		directionId: 0,
		lat: 53,
		lng: -6,
	};
	const update: LiveTripData = {
		routeId: "R1",
		directionId: 0,
		stopTimeUpdates: [],
	};

	test("keeps an undated evening run through midnight and expires it after the buffer", () => {
		const live = {
			...update,
			firstObservation: createTripClock(new Date("2026-12-01T23:39:00Z"))
				.observation,
		};
		for (const [iso, eta] of [
			["2026-12-01T23:50:00Z", 1200],
			["2026-12-02T00:05:00Z", 300],
		] as const) {
			const clock = createTripClock(new Date(iso));
			for (const instance of [
				activeTripInstances(live, [], bounds, bounds.endSec, clock),
				activeTripInstances(undefined, [vehicle], bounds, bounds.endSec, clock),
			]) {
				expect(instance).toHaveLength(1);
				expect(bounds.endSec - instance[0]!.nowSec).toBe(eta);
			}
		}
		const morning = createTripClock(new Date("2026-12-02T06:00:00Z"));
		expect(
			activeTripInstances(live, [], bounds, bounds.endSec, morning),
		).toEqual([]);
	});

	test("an undated skipped-stop update observed yesterday cannot suppress today's GPS", () => {
		const old = {
			...update,
			firstObservation: createTripClock(new Date("2026-11-30T23:40:00Z"))
				.observation,
			stopTimeUpdates: [
				{
					sequence: 2,
					stopId: "S2",
					scheduleRelationship: "SKIPPED",
					arrivalDelaySec: null,
					departureDelaySec: null,
				},
			],
		};
		const gps = { ...vehicle, serviceDay: evening.today };
		expect(
			activeTripInstances(old, [gps], bounds, bounds.endSec, evening),
		).toMatchObject([{ live: undefined, vehicle: gps }]);
	});

	test.each([
		["same-day", "2026-12-01T12:16:00Z", 12 * 3600, "20261201"],
		["overnight", "2026-12-02T05:16:00Z", 29 * 3600, "20261201"],
	] as const)("a fresh %s GPS-only run 16 minutes late keeps its five-minute ETA", (_, now, endSec, date) => {
		const clock = createTripClock(new Date(now));
		const bounds = { startSec: endSec - 1800, endSec };
		const gps = {
			...vehicle,
			serviceDay: parseServiceDay(date),
			timestamp: clock.epochSeconds - 10,
		};
		const [instance] = activeTripInstances(
			undefined,
			[gps],
			bounds,
			endSec,
			clock,
		);
		expect(instance).toBeDefined();
		expect(
			decideScheduleVehicleArrival(
				{ stop_sequence: 2, arrival_sec: endSec },
				gps,
				[{ ...gps, sequence: 1, arrivalSec: endSec - 300 }],
				instance!.nowSec,
			),
		).toMatchObject({ keep: true, etaSec: 300 });
		expect(
			activeTripInstances(
				undefined,
				[{ ...gps, timestamp: clock.epochSeconds - 600 }],
				bounds,
				endSec,
				clock,
			),
		).toEqual([]);
	});

	test("keeps each current feed when the other feed still refers to yesterday", () => {
		const yesterday = evening.today - 86400;
		const gps = { ...vehicle, serviceDay: evening.today };
		const prediction = { ...update, serviceDay: evening.today };
		expect(
			activeTripInstances(
				{ ...update, serviceDay: yesterday },
				[gps],
				bounds,
				bounds.endSec,
				evening,
			),
		).toMatchObject([{ vehicle: gps, live: undefined }]);
		const oldGps = { ...vehicle, serviceDay: yesterday };
		expect(
			activeTripInstances(prediction, [oldGps], bounds, bounds.endSec, evening),
		).toMatchObject([{ live: prediction, vehicle: undefined }]);
		expect(
			activeTripInstances(undefined, [oldGps], bounds, bounds.endSec, evening),
		).toEqual([]);
	});
});

test("absolute times keyed by stop ID propagate from their matched sequences", () => {
	const day = Date.UTC(2026, 11, 1) / 1000;
	const live: LiveTripData = {
		routeId: "R1",
		directionId: 0,
		stopTimeUpdates: [
			{ stopId: "S2", arrivalTime: day + 1160 },
			{ stopId: "S4", arrivalTime: day + 1480 },
		].map((event) => ({
			...event,
			sequence: 0,
			arrivalDelaySec: null,
			departureDelaySec: null,
			scheduleRelationship: "SCHEDULED",
		})),
	};
	resolveTripStopUpdates(live, scheduledFour);
	expect(
		mergeTripStops("T1", scheduledFour, live, stops)?.stops.map(
			(stop) => stop.arrivalDelaySec,
		),
	).toEqual([null, 60, 60, 180]);
});

test("dated delay-only updates keyed by stop ID begin at the matched stop", () => {
	const live: LiveTripData = {
		routeId: "R1",
		directionId: 0,
		serviceDay: parseServiceDay("20261201"),
		stopTimeUpdates: [
			{
				sequence: 0,
				stopId: "S2",
				scheduleRelationship: "SCHEDULED",
				arrivalDelaySec: 60,
				departureDelaySec: null,
			},
		],
	};
	resolveTripStopUpdates(live, scheduledFour);
	expect(
		mergeTripStops("T1", scheduledFour, live, stops)?.stops.map(
			(stop) => stop.arrivalDelaySec,
		),
	).toEqual([null, 60, 60, 60]);
});
