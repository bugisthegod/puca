export type Train = {
	code: string;
	lat: number;
	lng: number;
	status: "R" | "N" | "T"; // Running, Not yet running, Terminated
	message: string;
	direction: string;
	date: string;
};

export type StationTrain = {
	trainCode: string;
	stationName: string;
	stationCode: string;
	origin: string;
	destination: string;
	originTime: string;
	destinationTime: string;
	status: string;
	lastLocation: string;
	dueIn: number;
	late: number;
	expArrival: string;
	expDepart: string;
	schArrival: string;
	schDepart: string;
	direction: string;
	trainType: string;
};

export type Station = {
	name: string;
	code: string;
	lat: number;
	lng: number;
};

export type SearchResult = {
	code: string;
	origin: string;
	destination: string;
	fromDep: string;
	toArr: string;
	status: "running" | "ready" | "unmapped" | "scheduled"; // running/ready can be focused; unmapped is active without valid coordinates.
};

export type TrainFocusSummary = {
	trainCode: string;
	directionName: string | null;
	stopsAway: number | null;
	etaMinutes: number | null;
	isOriginStop: boolean;
};

export type Mode = "train" | "bus" | "luas";

export type BusOperator = "dublinbus" | "buseireann" | "goahead";

export const OPERATORS: readonly BusOperator[] = [
	"dublinbus",
	"buseireann",
	"goahead",
];

export type RealtimeStatus = "ok" | "stale" | "unavailable" | "route-mismatch";

export type RealtimeHealth = {
	status: RealtimeStatus;
	ageSec: number | null;
};

export type VehicleBounds = {
	north: number;
	south: number;
	east: number;
	west: number;
};

export type BusRoute = {
	id: string;
	shortName: string;
	longName: string;
};

type BusStop = {
	id: string;
	name: string;
	lat: number;
	lng: number;
};

export type BusVariant = {
	shapeId: string;
	tripCount: number;
	branches: [number, number][][];
};

type BusDirectionShape = {
	headsign: string;
	coords: [number, number][];
	stops: BusStop[];
	variants?: BusVariant[];
};

export type BusShape = { [direction: string]: BusDirectionShape } | null;

export type FocusContext = {
	tripId: string;
	operator: BusOperator;
	routeShortName: string;
	direction: string;
	targetStopId: string;
	targetStopCode: string;
	targetStopName: string;
	targetStopLat: number;
	targetStopLng: number;
	targetStopSequence: number;
	vehicleStopSequence: number | null;
};

export type BusVehicle = {
	tripId: string;
	operator?: BusOperator;
	routeId: string;
	routeShortName: string;
	lat: number;
	lng: number;
	bearing: number | null;
	speed: number | null;
	timestamp: number;
	label: string;
	directionId: number;
	shapeId: string | null;
	stale: boolean;
};

export type TrainMovement = {
	trainCode: string;
	stationName: string;
	stationCode: string;
	scheduledArrival: string;
	scheduledDepart: string;
	expectedArrival: string;
	expectedDepart: string;
	arrival: string;
	departure: string;
	stopType: string; // C=Current, O=Origin, S=Stop, T=Terminus, D=Destination
	locationType: string; // O=Origin, S=Stop, T=Timing/pass-through point, D=Destination
};

export type LuasLine = "green" | "red" | "both";

export type LuasStop = {
	id: string;
	platformIds: string[];
	name: string;
	lat: number;
	lng: number;
	line: LuasLine;
};

export type LuasArrival = {
	stopId: string;
	routeShortName: string;
	headsign: string;
	etaSeconds: number;
	departureSec: number;
	departureTime: string;
};
