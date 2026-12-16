import { expect, test } from "bun:test";
import {
	formatAlertDescription,
	matchesAlertTarget,
	relevantAlertPeriod,
} from "../src/client/serviceAlerts";
import { resolveAlertScope } from "../src/gtfsr/serviceAlertScope";

test("resolves matching GTFS stops and routes without labelling intercity routes as local", () => {
	const rail = resolveAlertScope([
		{ stop_id: "8220IR0027" },
		{ agency_id: "IR" },
	]);
	expect(rail.modes).toEqual(["train"]);
	expect(rail.regions).toEqual(["dublin"]);
	expect(rail.stopNames).toEqual(["Drumcondra"]);
	expect(
		rail.targets.some((target) =>
			matchesAlertTarget(target, { mode: "train", stationCodes: ["DCDRA"] }),
		),
	).toBe(true);

	const waterford = resolveAlertScope([{ route_id: "WFRD_W4_c_b" }]);
	expect(waterford.routeNames).toEqual(["W4"]);
	expect(waterford.regions).toEqual(["waterford"]);
	expect(resolveAlertScope([{ route_id: "2_100_c_e" }]).regions).toEqual([]);
	expect(
		resolveAlertScope([{ agency_id: "IR" }, { agency_id: "10000" }]).modes,
	).toEqual([]);
});

test("requires every selector field when ranking an alert for the current route or stop", () => {
	const [target] = resolveAlertScope([
		{
			route_id: "WFRD_W4_c_b",
			stop_id: "fixture-stop",
			direction_id: 0,
		},
	]).targets;
	if (!target) throw new Error("Missing target");
	const selection = {
		mode: "bus",
		operator: "buseireann",
		routeShortName: "w4",
		stopId: "fixture-stop",
		directionId: "0",
	} as const;
	expect(matchesAlertTarget(target, selection)).toBe(true);
	expect(matchesAlertTarget(target, { ...selection, stopId: null })).toBe(
		false,
	);
	expect(matchesAlertTarget(target, { ...selection, directionId: "1" })).toBe(
		false,
	);
	expect(
		matchesAlertTarget(target, { ...selection, operator: "dublinbus" }),
	).toBe(false);
});

test("breaks up flattened departures without removing any words or times", () => {
	const text =
		"Changes to Maynooth services. Morning 06:29 hrs to Docklands 07:25hrs to Maynooth Evening 16:00hrs via Newcomen";
	const paragraphs = formatAlertDescription(text);
	expect(paragraphs).toEqual([
		"Changes to Maynooth services.",
		"Morning",
		"06:29 hrs to Docklands",
		"07:25hrs to Maynooth",
		"Evening",
		"16:00hrs via Newcomen",
	]);
	expect(paragraphs.join(" ")).toBe(text);
});

test("keeps contact opening hours in the same paragraph as their time ranges", () => {
	const contact =
		"Customers can call our customer service line, open from 07:00 - 19:00hrs Monday to Friday, 08:00 – 18:00hrs Saturday and 10:00 - 18:00hrs Sunday and public holidays.";
	expect(formatAlertDescription(contact)).toEqual([contact]);
	const notice = `Morning 06:29hrs to Docklands. ${contact}`;
	const paragraphs = formatAlertDescription(notice);
	expect(paragraphs.join(" ")).toBe(notice);
	expect(paragraphs.some((paragraph) => paragraph.endsWith(contact))).toBe(
		true,
	);
});

test("keeps subsequent prose and standalone times out of a departure list", () => {
	const service =
		"06:29hrs to Docklands, with connections available after 08:00hrs.";
	const contact =
		"Customer service opens at 09:00hrs, and 17:00hrs is the last time to call.";
	expect(formatAlertDescription(`Morning ${service} ${contact}`)).toEqual([
		"Morning",
		service,
		contact,
	]);
});

test("preserves publisher line breaks and separates explicit bullets in flattened text", () => {
	const firstLine = "Check your station before travelling. "
		.repeat(13)
		.trimEnd();
	expect(
		formatAlertDescription(
			`${firstLine}\r\nEvening services continue as usual.`,
		),
	).toEqual([firstLine, "Evening services continue as usual."]);
	expect(
		formatAlertDescription("Stop closed. • Use stop 1996. • Allow extra time."),
	).toEqual(["Stop closed.", "• Use stop 1996.", "• Allow extra time."]);
});

test("classifies the Watling Street closure using its stop-only selector", () => {
	const scope = resolveAlertScope([{ stop_id: "8220DB001997" }]);
	expect(scope.modes).toEqual(["bus"]);
	expect(scope.regions).toEqual(["dublin"]);
	expect(scope.stopNames).toEqual(["Watling Street"]);
});

test("chooses an active or upcoming notice period and omits past periods", () => {
	const expired = { start: 5, end: 15 };
	const active = { start: 20, end: 40 };
	const upcoming = { start: 50, end: null };
	expect(relevantAlertPeriod([expired, upcoming, active], 30)).toEqual(active);
	expect(relevantAlertPeriod([expired, upcoming, active], 45)).toEqual(
		upcoming,
	);
	expect(
		relevantAlertPeriod([expired, { start: 50, end: 49 }], 30),
	).toBeUndefined();
});
