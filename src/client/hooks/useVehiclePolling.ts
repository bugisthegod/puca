import { useEffect, useRef, useState } from "react";
import { readRealtimeHealth } from "../../realtime";
import type {
	BusOperator,
	BusVehicle,
	RealtimeHealth,
	Train,
} from "../../types";
import { isInServiceHours } from "../../utils";
import type { Mode } from "./useVehicleMap";

export function vehiclePollingResetKey(
	mode: Mode,
	operator: BusOperator,
	route: string | null,
	direction: string | null,
): string {
	return [mode, operator, route ?? "", direction ?? ""].join("|");
}

export function trainSignature(train: Train): string {
	return [
		train.code,
		train.status,
		train.lat.toFixed(5),
		train.lng.toFixed(5),
		train.message,
		train.date,
	].join("|");
}

export function busVehicleSignature(vehicle: BusVehicle): string {
	return [
		vehicle.tripId || vehicle.label,
		vehicle.operator ?? "",
		vehicle.routeId,
		vehicle.directionId,
		vehicle.lat.toFixed(5),
		vehicle.lng.toFixed(5),
		Math.round(vehicle.bearing ?? -1),
		Math.round(vehicle.speed ?? -1),
		vehicle.stale ? 1 : 0,
	].join("|");
}

export function snapshotSignature<T>(
	items: T[],
	itemSignature: (item: T) => string,
): string {
	return items.map(itemSignature).sort().join("\n");
}

export function singleFlightPoll(
	poll: (signal: AbortSignal) => Promise<void>,
	timeoutMs = 30_000,
) {
	let activeController: AbortController | null = null;

	async function tick() {
		if (activeController) return;
		const controller = new AbortController();
		activeController = controller;
		const timer = setTimeout(() => controller.abort(), timeoutMs);
		try {
			await poll(controller.signal);
		} finally {
			clearTimeout(timer);
			activeController = null;
		}
	}

	return { tick, abort: () => activeController?.abort() };
}

export function useVehiclePolling(
	mode: Mode,
	busOperator: BusOperator,
	busRoute: string | null,
	busDirection: string | null,
	busRefreshKey: string | null = null,
) {
	const [trains, setTrains] = useState<Train[]>([]);
	const [buses, setBuses] = useState<BusVehicle[]>([]);
	const [busRealtimeHealth, setBusRealtimeHealth] =
		useState<RealtimeHealth | null>(null);
	const [dataChangedAt, setDataChangedAt] = useState<number | null>(null);
	const [clockNow, setClockNow] = useState(() => Date.now());
	const [inService, setInService] = useState<boolean>(() =>
		isInServiceHours(mode),
	);
	const [trainsLoaded, setTrainsLoaded] = useState(false);
	const lastSnapshotSignatureRef = useRef<string | null>(null);
	const resetKeyRef = useRef<string | null>(null);

	useEffect(() => {
		if (mode === "luas") return;
		setClockNow(Date.now());
		const id = setInterval(() => setClockNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, [mode]);

	useEffect(() => {
		const update = () => setInService(isInServiceHours(mode));
		update();
		const id = setInterval(update, 60_000);
		return () => clearInterval(id);
	}, [mode]);

	useEffect(() => {
		let cancelled = false;

		function markChangedIfNeeded(nextSignature: string) {
			if (nextSignature === lastSnapshotSignatureRef.current) return;
			lastSnapshotSignatureRef.current = nextSignature;
			setDataChangedAt(Date.now());
		}

		async function fetchTrains(signal: AbortSignal) {
			try {
				const res = await fetch("/api/trains", {
					signal,
				});
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const data: Train[] = await res.json();
				if (cancelled) return;
				setTrains(data);
				setTrainsLoaded(true);
				markChangedIfNeeded(snapshotSignature(data, trainSignature));
			} catch (err) {
				if (cancelled) return;
				console.error("Failed to fetch trains:", err);
			}
		}

		async function fetchBuses(
			operator: BusOperator,
			route: string,
			direction: string,
			signal: AbortSignal,
		) {
			try {
				const res = await fetch(
					`/api/bus/vehicles?operator=${encodeURIComponent(operator)}&route=${encodeURIComponent(route)}&direction=${encodeURIComponent(direction)}`,
					{ signal },
				);
				const realtimeHealth = readRealtimeHealth(res);
				if (!res.ok) {
					if (!cancelled) setBusRealtimeHealth(realtimeHealth);
					throw new Error(`HTTP ${res.status}`);
				}
				const data: BusVehicle[] = await res.json();
				if (cancelled) return;
				setBuses(data);
				setBusRealtimeHealth(realtimeHealth);
				markChangedIfNeeded(snapshotSignature(data, busVehicleSignature));
			} catch (err) {
				if (cancelled) return;
				console.error("Failed to fetch buses:", err);
			}
		}

		async function fetchAllBuses(signal: AbortSignal) {
			try {
				const res = await fetch("/api/bus/vehicles/all", {
					signal,
				});
				const realtimeHealth = readRealtimeHealth(res);
				if (!res.ok) {
					if (!cancelled) setBusRealtimeHealth(realtimeHealth);
					throw new Error(`HTTP ${res.status}`);
				}
				const data: BusVehicle[] = await res.json();
				if (cancelled) return;
				setBuses(data);
				setBusRealtimeHealth(realtimeHealth);
				markChangedIfNeeded(snapshotSignature(data, busVehicleSignature));
			} catch (err) {
				if (cancelled) return;
				console.error("Failed to fetch all buses:", err);
			}
		}

		if (!inService) {
			setTrains([]);
			setBuses([]);
			setBusRealtimeHealth(null);
			setTrainsLoaded(false);
			setDataChangedAt(null);
			return;
		}

		// A focus refresh restarts the effect so it can fetch immediately, but it is
		// deliberately excluded from this key: the current fleet stays rendered
		// while the focused vehicle and route segment settle.
		const resetKey = vehiclePollingResetKey(
			mode,
			busOperator,
			busRoute,
			busDirection,
		);
		const shouldReset = resetKeyRef.current !== resetKey;
		resetKeyRef.current = resetKey;
		if (shouldReset) {
			setBuses([]);
			setBusRealtimeHealth(null);
			setDataChangedAt(null);
			lastSnapshotSignatureRef.current = null;
			if (mode !== "train") setTrainsLoaded(false);
		}

		let poll: (signal: AbortSignal) => Promise<void>;
		let intervalMs = 0;
		if (mode === "train") {
			poll = fetchTrains;
			intervalMs = 30_000;
		} else if (mode === "luas") {
			setTrains([]);
			setBuses([]);
			setBusRealtimeHealth(null);
			setTrainsLoaded(false);
			setDataChangedAt(null);
			return;
		} else if (busRoute && busDirection) {
			const route = busRoute;
			const direction = busDirection;
			poll = (signal) => fetchBuses(busOperator, route, direction, signal);
			intervalMs = 15_000;
		} else if (!busRoute) {
			poll = fetchAllBuses;
			intervalMs = 15_000;
		} else {
			setBuses([]);
			setBusRealtimeHealth(null);
			setDataChangedAt(null);
			return;
		}

		const { tick, abort } = singleFlightPoll(poll);
		let interval: ReturnType<typeof setInterval> | null = null;
		const start = () => {
			if (interval) return;
			void tick();
			interval = setInterval(tick, intervalMs);
		};
		const stop = () => {
			if (!interval) return;
			clearInterval(interval);
			interval = null;
		};

		if (mode === "train") setTrainsLoaded(false);
		if (!document.hidden) start();
		const onVisibility = () => (document.hidden ? stop() : start());
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			cancelled = true;
			document.removeEventListener("visibilitychange", onVisibility);
			stop();
			abort();
		};
	}, [mode, busOperator, busRoute, busDirection, busRefreshKey, inService]);

	const lastUpdatedAgeSec =
		dataChangedAt === null
			? null
			: Math.max(0, Math.floor((clockNow - dataChangedAt) / 1000));

	return {
		trains,
		clockNow,
		buses,
		busRealtimeHealth,
		lastUpdatedAgeSec,
		inService,
		trainsLoaded,
	};
}
