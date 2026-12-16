import luasStops from "../data/luas-stops.json" with { type: "json" };
import stations from "../data/stations.json" with { type: "json" };
import trainRoutes from "../data/train-routes.json" with { type: "json" };
import trainStops from "../data/train-stops.json" with { type: "json" };
import type { AlertMode, AlertRegion, AlertTarget } from "../serviceAlerts";
import {
	type BusOperator,
	type BusRoute,
	type LuasStop,
	OPERATORS,
} from "../types";
import {
	operatorRouteById,
	operatorShapes,
	operatorStops,
	type StopsDict,
} from "./schedules";

export type AlertSelector = {
	agency_id?: string;
	route_id?: string;
	route_type?: number;
	stop_id?: string;
	direction_id?: number;
	trip?: { trip_id?: string; route_id?: string; direction_id?: number };
};

const agencyById: Record<string, Pick<AlertTarget, "mode" | "operator">> = {
	"1": { mode: "bus", operator: "dublinbus" },
	"2": { mode: "bus", operator: "buseireann" },
	"3": { mode: "bus", operator: "goahead" },
	"03C": { mode: "bus", operator: "goahead" },
	WFRD: { mode: "bus", operator: "buseireann" },
	IR: { mode: "train" },
	"10000": { mode: "luas" },
};

const luasRoutes = {
	"10000_RED_g_a": "red",
	"10000_GREEN_g_a": "green",
} as const;
const railById = new Map(trainRoutes.map((route) => [route.id, route]));
const stationCodeByName = new Map(
	stations.map(({ name, code }) => [name, code]),
);
const luasByPlatform = new Map(
	(luasStops as LuasStop[]).flatMap((stop) =>
		[stop.id, ...stop.platformIds].map((id) => [id, stop] as const),
	),
);
const busRoutes = new Map(
	OPERATORS.flatMap((operator) =>
		[...operatorRouteById[operator]].map(
			([id, route]) => [id, { ...route, operator }] as const,
		),
	),
);

// Approximate city areas. Route-only notices get a region only when the
// mapped route stays within one area, so intercity routes keep their route label.
const cityAreas: Record<
	AlertRegion,
	[lat: number, lng: number, latSpan: number, lngSpan: number]
> = {
	dublin: [53.35, -6.26, 0.18, 0.23],
	cork: [51.9, -8.47, 0.07, 0.12],
	galway: [53.27, -9.05, 0.065, 0.105],
	limerick: [52.66, -8.62, 0.07, 0.12],
	waterford: [52.26, -7.11, 0.06, 0.1],
	kilkenny: [52.65, -7.25, 0.045, 0.07],
	ennis: [52.85, -8.98, 0.045, 0.07],
	drogheda: [53.72, -6.35, 0.05, 0.08],
	sligo: [54.27, -8.48, 0.05, 0.08],
	athlone: [53.42, -7.94, 0.05, 0.08],
};
const regionAreas = Object.entries(cityAreas) as [
	AlertRegion,
	(typeof cityAreas)[AlertRegion],
][];

function getRegion({
	lat,
	lng,
}: {
	lat: number;
	lng: number;
}): AlertRegion | undefined {
	return regionAreas.find(
		([, [centerLat, centerLng, latSpan, lngSpan]]) =>
			Math.abs(lat - centerLat) <= latSpan &&
			Math.abs(lng - centerLng) <= lngSpan,
	)?.[0];
}

function modeForRouteType(routeType?: number): AlertMode | undefined {
	switch (routeType) {
		case 0:
			return "luas";
		case 2:
			return "train";
		case 3:
			return "bus";
	}
}

function routeRegion(
	route?: BusRoute & { operator: BusOperator },
): AlertRegion | undefined {
	if (!route) return;
	// NTA's operator code WFRD identifies the local Waterford bus network.
	if (route.id.startsWith("WFRD_")) return "waterford";
	const shape = operatorShapes[route.operator][route.id];
	const stops = Object.values(shape ?? {}).flatMap(
		(direction) => direction.stops,
	);
	const firstStop = stops[0];
	if (!firstStop || stops.length < 2) return;
	const region = getRegion(firstStop);
	return region && stops.every((stop) => getRegion(stop) === region)
		? region
		: undefined;
}

export function resolveAlertScope(selectors: AlertSelector[]) {
	const targets: AlertTarget[] = [];
	const specificModes = new Set<AlertMode>();
	const agencyModes = new Set<AlertMode>();
	const regions = new Set<AlertRegion>();
	const routeNames = new Set<string>();
	const stopNames = new Set<string>();

	for (const selector of selectors) {
		const routeId = selector.route_id ?? selector.trip?.route_id;
		const stopId = selector.stop_id;
		const agency = agencyById[selector.agency_id ?? ""];
		const busRoute = busRoutes.get(routeId ?? "");
		const railRoute = railById.get(routeId ?? "");
		const luasLine = luasRoutes[routeId as keyof typeof luasRoutes];
		const railStop = (trainStops as StopsDict)[stopId ?? ""];
		const luasStop = luasByPlatform.get(stopId ?? "");
		const busStop =
			stopId &&
			OPERATORS.map((operator) => operatorStops[operator][stopId]).find(
				Boolean,
			);
		const byType = modeForRouteType(selector.route_type);
		let specificMode = byType;
		if (railRoute || railStop) specificMode = "train";
		else if (luasLine || luasStop) specificMode = "luas";
		else if (busRoute || busStop) specificMode = "bus";

		const mode = specificMode ?? agency?.mode;
		const specific = Boolean(routeId || stopId || selector.trip || byType);
		if (mode) (specific ? specificModes : agencyModes).add(mode);
		if (!specific) continue;

		const stop = railStop || luasStop || busStop;
		const region = stop
			? getRegion(stop)
			: (routeRegion(busRoute) ?? (luasLine ? "dublin" : undefined));
		if (region) regions.add(region);
		if (stop) stopNames.add(stop.name);
		if (busRoute) routeNames.add(busRoute.shortName);
		if (railRoute) routeNames.add(railRoute.longName);
		if (luasLine)
			routeNames.add(luasLine === "red" ? "Red Line" : "Green Line");

		const directionId = selector.direction_id ?? selector.trip?.direction_id;
		targets.push({
			mode,
			operator: busRoute?.operator ?? agency?.operator,
			stopId: luasStop ? luasStop.id : stopId,
			stationCode: railStop ? stationCodeByName.get(railStop.name) : undefined,
			routeId,
			routeShortName: busRoute?.shortName,
			luasLine,
			tripId: selector.trip?.trip_id,
			directionId: directionId === undefined ? undefined : String(directionId),
		});
	}

	return {
		targets,
		modes: specificModes.size
			? [...specificModes]
			: agencyModes.size === 1
				? [...agencyModes]
				: [],
		regions: [...regions],
		routeNames: [...routeNames],
		stopNames: [...stopNames],
	};
}
