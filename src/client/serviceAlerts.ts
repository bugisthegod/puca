import type { AlertMode, AlertPeriod, AlertTarget } from "../serviceAlerts";
import type { BusOperator, LuasLine } from "../types";

export type AlertSelection = {
	mode: AlertMode;
	operator?: BusOperator;
	routeShortName?: string | null;
	stopId?: string | null;
	stationCodes?: string[];
	luasLine?: LuasLine;
	tripId?: string;
	directionId?: string | null;
};

export function matchesAlertTarget(
	target: AlertTarget,
	selection: AlertSelection,
): boolean {
	if (target.mode !== selection.mode) return false;
	if (target.operator && target.operator !== selection.operator) return false;
	if (target.tripId && target.tripId !== selection.tripId) return false;
	if (target.directionId && target.directionId !== selection.directionId)
		return false;

	const matchesStop = target.stationCode
		? selection.stationCodes?.includes(target.stationCode)
		: target.stopId === selection.stopId;
	if (target.stopId && !matchesStop) return false;
	if (target.routeId && !target.tripId) {
		if (target.luasLine) {
			if (
				selection.luasLine !== target.luasLine &&
				selection.luasLine !== "both"
			)
				return false;
		} else if (
			!target.routeShortName ||
			target.routeShortName.toLowerCase() !==
				selection.routeShortName?.toLowerCase()
		) {
			return false;
		}
	}

	return Boolean(target.stopId || target.routeId || target.tripId);
}

export function relevantAlertPeriod(
	periods: AlertPeriod[],
	now = Date.now(),
): AlertPeriod | undefined {
	return (
		periods.find(
			({ start, end }) =>
				(start === null || start <= now) && (end === null || end > now),
		) ??
		periods
			.filter(
				({ start, end }) =>
					start !== null && start > now && (end === null || end >= start),
			)
			.sort((a, b) => (a.start ?? 0) - (b.start ?? 0))[0]
	);
}

const sentences =
	typeof Intl.Segmenter === "function"
		? new Intl.Segmenter("en", { granularity: "sentence" })
		: null;
const DEPARTURE_HEADING = /^(Morning|Evening)[ \t]+(?=\d{1,2}:\d{2}\s*hrs?\b)/;
const DEPARTURE_START = /^\d{1,2}:\d{2}\s*hrs?\b/;

function groupSentences(text: string): string[] {
	if (!sentences || text.length <= 420) return [text];
	const paragraphs: string[] = [];
	let paragraph = "";
	for (const { segment } of sentences.segment(text)) {
		if (paragraph && paragraph.length + segment.trimEnd().length > 420) {
			paragraphs.push(paragraph.trimEnd());
			paragraph = "";
		}
		paragraph += segment;
	}
	if (paragraph) paragraphs.push(paragraph.trimEnd());
	return paragraphs;
}

function formatDepartureSection(text: string): string[] {
	const heading = DEPARTURE_HEADING.exec(text);
	if (!heading || !sentences) return groupSentences(text);

	const blocks = [heading[0].trim()];
	const departures = text.slice(heading[0].length);
	for (const { segment, index } of sentences.segment(departures)) {
		const sentence = segment.trim();
		// Once the timetable gives way to prose, leave its inline times alone.
		if (!DEPARTURE_START.test(sentence)) {
			return [...blocks, ...groupSentences(departures.slice(index).trim())];
		}
		const rows = sentence.replace(
			/[ \t]+(?=\d{1,2}:\d{2}\s*hrs?\b)/g,
			(space: string, offset: number) =>
				/(?:[-–—]|\b(?:at|from|until|after|before|between|to|and))$/i.test(
					sentence.slice(0, offset).trimEnd(),
				)
					? space
					: "\n",
		);
		blocks.push(...rows.split("\n"));
	}
	return blocks;
}

export function formatAlertDescription(description: string): string[] {
	const lines = description.trim().split(/\r\n|\n|\r/);
	if (lines.length > 1) return lines.map((line) => line.trim()).filter(Boolean);

	return description
		.trim()
		.split(/[ \t]+(?=•|\b(?:Morning|Evening)[ \t]+\d{1,2}:\d{2}\s*hrs?\b)/)
		.filter(Boolean)
		.flatMap((part) =>
			part.startsWith("•") ? [part] : formatDepartureSection(part),
		);
}
