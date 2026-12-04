import { dublinSecondsSinceMidnight } from "../utils";
import type { ScheduledRow } from "./schedules";

export type LiveTripData = {
	routeId: string;
	directionId: number;
	serviceDay?: number;
	firstObservation?: TripObservation;
	stopTimeUpdates: Array<{
		sequence: number;
		stopId: string;
		arrivalDelaySec: number | null;
		arrivalTime?: number;
		departureDelaySec: number | null;
		departureTime?: number;
		scheduleRelationship: string;
	}>;
};

export type GpsInferredDelay = { fromSequence: number; delaySec: number };
export type ArrivalTimingSource = "nta" | "gps-inferred" | "schedule";
export type ArrivalTiming = {
	delaySec: number | null;
	expectedArrivalSec: number | null;
	etaSec: number | null;
	source: ArrivalTimingSource;
};
export type TripStopPoint = {
	sequence: number;
	lat: number;
	lng: number;
	arrivalSec?: number;
};
type DelayFallbackMode = "prior-only" | "forward-if-no-prior";

export function sortedStopTimeUpdates(
	stopTimeUpdates: LiveTripData["stopTimeUpdates"],
): LiveTripData["stopTimeUpdates"] {
	return [...stopTimeUpdates].sort((a, b) => a.sequence - b.sequence);
}

export function findClosestTripStop(
	vehicle: { lat: number; lng: number } | null,
	tripStopCoords: TripStopPoint[],
): TripStopPoint | null {
	if (!vehicle) return null;
	let closest: TripStopPoint | null = null;
	let minDistSq = Infinity;
	for (const ts of tripStopCoords) {
		// Raw degree² rather than meters² — fine for picking the closest stop
		// along a single trip (relative order is preserved as long as stops are
		// roughly collinear). Would need cos(lat) scaling for cross-route nearest-
		// vehicle matching.
		const dLat = ts.lat - vehicle.lat;
		const dLng = ts.lng - vehicle.lng;
		const d = dLat * dLat + dLng * dLng;
		if (d < minDistSq) {
			minDistSq = d;
			closest = ts;
		}
	}
	return closest;
}

// A half-day offset makes the intended service day ambiguous. Apply this
// sanity check to delay observations only; scheduled waits may span hours.
export function usableDelaySeconds(value: unknown): number | null {
	return typeof value === "number" &&
		Number.isInteger(value) &&
		Math.abs(value) < 12 * 3600
		? value
		: null;
}

// Use the last stop sequence with a valid realtime arrival delay.
export function tripEndDelay(live: LiveTripData | undefined): number {
	let lastSequence = -1;
	let endDelay = 0;
	for (const update of live?.stopTimeUpdates ?? []) {
		const delay = usableDelaySeconds(update.arrivalDelaySec);
		if (delay !== null && update.sequence > lastSequence) {
			lastSequence = update.sequence;
			endDelay = delay;
		}
	}
	return endDelay;
}

export function getPropagatedDelay(
	stopTimeUpdates: LiveTripData["stopTimeUpdates"],
	sequence: number,
	fallbackMode: DelayFallbackMode,
	stopTimeUpdatesSorted = false,
): number | null {
	let propagated: number | null = null;
	const updates = stopTimeUpdatesSorted
		? stopTimeUpdates
		: sortedStopTimeUpdates(stopTimeUpdates);
	for (const stu of updates) {
		const delay = usableDelaySeconds(stu.arrivalDelaySec);
		if (delay === null) continue;
		if (stu.sequence <= sequence) propagated = delay;
		else if (fallbackMode === "forward-if-no-prior" && propagated === null) {
			propagated = delay;
			break;
		} else break;
	}
	return propagated;
}

export function computeArrivalTiming({
	arrivalSec,
	sequence,
	live,
	gpsInferredDelay,
	nowSec,
	delayFallbackMode,
	stopTimeUpdatesSorted = false,
}: {
	arrivalSec: number;
	sequence: number;
	live: LiveTripData | undefined;
	gpsInferredDelay: GpsInferredDelay | null;
	nowSec: number | null;
	delayFallbackMode: DelayFallbackMode;
	stopTimeUpdatesSorted?: boolean;
}): ArrivalTiming {
	const ntaDelay = live
		? getPropagatedDelay(
				live.stopTimeUpdates,
				sequence,
				delayFallbackMode,
				stopTimeUpdatesSorted,
			)
		: null;
	const inferredDelay =
		gpsInferredDelay && sequence >= gpsInferredDelay.fromSequence
			? usableDelaySeconds(gpsInferredDelay.delaySec)
			: null;
	const delaySec = ntaDelay ?? inferredDelay;
	const source: ArrivalTimingSource =
		ntaDelay !== null
			? "nta"
			: inferredDelay !== null
				? "gps-inferred"
				: "schedule";
	const expectedArrivalSec = delaySec !== null ? arrivalSec + delaySec : null;
	const etaSec =
		nowSec === null ? null : (expectedArrivalSec ?? arrivalSec) - nowSec;
	return { delaySec, expectedArrivalSec, etaSec, source };
}

const DAY_SECONDS = 86400;
const PRE_DEPARTURE_WINDOW_SEC = 15 * 60;
const NOON_SECONDS = DAY_SECONDS / 2;
export const ENDED_TRIP_BUFFER_SEC = 15 * 60;
const dublinDate = new Intl.DateTimeFormat("en-CA", {
	timeZone: "Europe/Dublin",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

// Store a GTFS calendar date as UTC midnight seconds for calendar arithmetic.
export function parseServiceDay(date: string | undefined): number | undefined {
	if (typeof date !== "string" || !/^\d{8}$/.test(date)) return undefined;
	const isoDate = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
	const midnight = new Date(`${isoDate}T00:00:00Z`);
	if (!Number.isFinite(midnight.getTime())) return undefined;
	if (midnight.toISOString().slice(0, 10) !== isoDate) return undefined;
	return midnight.getTime() / 1000;
}

type TripObservation = { day: number; seconds: number };

export type TripClock = ReturnType<typeof createTripClock>;

export function matchesVehicleServiceDay(
	update?: LiveTripData,
	vehicleDay?: number,
): boolean {
	if (vehicleDay === undefined || !update) return true;
	if (update.serviceDay !== undefined) return update.serviceDay === vehicleDay;
	// An observation after midnight can still describe the previous service day.
	return !update.firstObservation || update.firstObservation.day >= vehicleDay;
}

function serviceDayOrigin(day: number): number {
	// GTFS uses local noon minus 12 elapsed hours. Dublin's offset at UTC
	// noon is also its offset at local noon.
	const utcNoon = new Date((day + NOON_SECONDS) * 1000);
	return day + NOON_SECONDS - dublinSecondsSinceMidnight(utcNoon);
}

export function resolveTripStopUpdates(
	live: LiveTripData,
	stops: readonly ScheduledRow[],
): void {
	const matches = live.stopTimeUpdates.flatMap((update) => {
		const { sequence, stopId } = update;
		const rows = stops.filter((stop) =>
			sequence > 0 ? stop.sequence === sequence : stop.stopId === stopId,
		);
		const stop = rows.length === 1 ? rows[0] : undefined;
		if (!stop) return [];
		update.sequence = stop.sequence;
		return [{ update, stop }];
	});
	if (live.serviceDay !== undefined) return;
	for (const { update, stop } of matches) {
		const time = update.arrivalTime ?? update.departureTime;
		if (time === undefined) continue;
		const delay =
			update.arrivalTime === undefined
				? update.departureDelaySec
				: update.arrivalDelaySec;
		// Removing the schedule offset and delay leaves the service-day origin,
		// which is within one hour of UTC midnight in Dublin.
		const day =
			Math.round(
				(time - stop.arrivalSec - (usableDelaySeconds(delay) ?? 0)) /
					DAY_SECONDS,
			) * DAY_SECONDS;
		const origin = serviceDayOrigin(day);
		if (usableDelaySeconds(time - origin - stop.arrivalSec) === null) continue;
		live.serviceDay = day;
		for (const { update: event, stop: scheduled } of matches) {
			if (event.arrivalTime !== undefined) {
				event.arrivalDelaySec = usableDelaySeconds(
					event.arrivalTime - origin - scheduled.arrivalSec,
				);
			}
		}
		return;
	}
}

export function createTripClock(now = new Date()) {
	const { year, month, day } = Object.fromEntries(
		dublinDate.formatToParts(now).map(({ type, value }) => [type, value]),
	);
	const today = Date.UTC(Number(year), Number(month) - 1, Number(day)) / 1000;
	const epochSeconds = Math.floor(now.getTime() / 1000);
	const serviceOrigins = new Map<number, number>();

	return {
		today,
		yesterday: today - DAY_SECONDS,
		epochSeconds,
		get observation(): TripObservation {
			return { day: today, seconds: this.onServiceDay(today) };
		},
		onServiceDay(day: number) {
			let origin = serviceOrigins.get(day);
			if (origin === undefined) {
				origin = serviceDayOrigin(day);
				serviceOrigins.set(day, origin);
			}
			return epochSeconds - origin;
		},
	};
}

export function tripClockSeconds(
	clock: TripClock,
	scheduledEndSec: number,
	serviceDay?: number,
	expectedEndSec = scheduledEndSec,
	firstObservation?: TripObservation,
	scheduledStartSec?: number,
): number {
	if (serviceDay !== undefined) return clock.onServiceDay(serviceDay);
	const day = firstObservation?.day ?? clock.today;
	if (!isOvernightTrip(scheduledEndSec, expectedEndSec))
		return clock.onServiceDay(day);
	// A vehicle can report before its scheduled departure. Use a short
	// pre-departure window so a morning observation cannot revive tonight's run.
	const observedSec = firstObservation?.seconds ?? clock.onServiceDay(day);
	const startedToday =
		scheduledStartSec !== undefined &&
		observedSec >= scheduledStartSec - PRE_DEPARTURE_WINDOW_SEC;
	return clock.onServiceDay(startedToday ? day : day - DAY_SECONDS);
}

export function isOvernightTrip(
	scheduledEndSec: number,
	expectedEndSec: number,
): boolean {
	return Math.max(scheduledEndSec, expectedEndSec) >= DAY_SECONDS;
}
