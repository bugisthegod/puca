import type { BusOperator, LuasLine } from "./types";

export const ALERTS_UPDATED_AT_HEADER = "x-puca-alerts-updated-at";

export type AlertMode = "bus" | "train" | "luas";

export const ALERT_REGIONS = [
	"dublin",
	"cork",
	"galway",
	"limerick",
	"waterford",
	"kilkenny",
	"ennis",
	"drogheda",
	"sligo",
	"athlone",
] as const;

export type AlertRegion = (typeof ALERT_REGIONS)[number];

export type AlertTarget = {
	mode?: AlertMode;
	operator?: BusOperator;
	stopId?: string;
	stationCode?: string;
	routeId?: string;
	routeShortName?: string;
	luasLine?: LuasLine;
	tripId?: string;
	directionId?: string;
};

export type AlertPeriod = { start: number | null; end: number | null };

export type ServiceAlert = {
	id: string;
	title: string;
	description: string;
	modes: AlertMode[];
	regions: AlertRegion[];
	routeNames: string[];
	stopNames: string[];
	periods: AlertPeriod[];
	targets: AlertTarget[];
	url: string | null;
};
