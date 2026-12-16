import { rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { errToMeta, log } from "../logger";
import type { AlertPeriod, ServiceAlert } from "../serviceAlerts";
import { type AlertSelector, resolveAlertScope } from "./serviceAlertScope";

const NTA_ALERTS_URL =
	"https://api.nationaltransport.ie/gtfsr/v2/alerts?format=json";
const REFRESH_INTERVAL_MS = 60 * 60_000;
const RETRY_INTERVAL_MS = 5 * 60_000;
// NTA uses 1 January 2999 for notices without a scheduled end.
const NTA_OPEN_ENDED_TIMESTAMP = 32_472_144_000_000;
const SNAPSHOT_PATH = join(
	process.env.BUS_DB_DIR ?? "./src/data",
	"nta-service-alerts.json",
);

type TranslatedText = {
	translation?: { text?: string; language?: string }[];
};

type AlertFeed = {
	header?: { gtfs_realtime_version?: string };
	entity?: {
		alert?: {
			header_text?: TranslatedText;
			description_text?: TranslatedText;
			active_period?: { start?: string | number; end?: string | number }[];
			informed_entity?: AlertSelector[];
			url?: TranslatedText;
		};
	}[];
};

type CachedAlert = ServiceAlert & { expiresAt: number };
type AlertSnapshot = { fetchedAt: number; feed: AlertFeed };

let cache: { alerts: CachedAlert[]; fetchedAt: number } | null = null;
let nextRefreshAt = 0;
let refreshing = false;

function readText(field?: TranslatedText): string {
	const translations = field?.translation;
	const english = translations?.find(({ language }) => language === "en");
	return (english?.text ?? translations?.[0]?.text ?? "").trim();
}

function timestamp(value?: string | number): number | null {
	const ms = Number(value) * 1000;
	return Number.isFinite(new Date(ms).getTime()) &&
		ms > 0 &&
		ms !== NTA_OPEN_ENDED_TIMESTAMP
		? ms
		: null;
}

function alertUrl(value?: TranslatedText): string | null {
	const url = URL.parse(readText(value));
	return url && (url.protocol === "https:" || url.protocol === "http:")
		? url.href
		: null;
}

function readAlerts(feed: AlertFeed): CachedAlert[] {
	const entities = feed.entity ?? [];
	if (!feed.header?.gtfs_realtime_version || !Array.isArray(entities)) {
		throw new Error("Invalid GTFS-Realtime alerts feed");
	}

	const alerts = new Map<
		string,
		{
			id: string;
			title: string;
			description: string;
			selectors: AlertSelector[];
			periods: AlertPeriod[];
			expiresAt: number;
			url: string | null;
		}
	>();
	for (const { alert } of entities) {
		if (!alert) continue;
		const title = readText(alert.header_text);
		const description = readText(alert.description_text);
		if (!title && !description) continue;

		// Track the visible notice even if the publisher changes its entity ID.
		const id = Bun.CryptoHasher.hash(
			"sha256",
			JSON.stringify([title, description]),
			"hex",
		);
		const periods =
			alert.active_period?.map(({ start, end }) => ({
				start: timestamp(start),
				end: timestamp(end),
			})) ?? [];
		const expiresAt = periods.length
			? Math.max(...periods.map(({ end }) => end ?? Infinity))
			: Infinity;
		const previous = alerts.get(id);
		alerts.set(id, {
			id,
			title,
			description,
			selectors: [
				...(previous?.selectors ?? []),
				...(alert.informed_entity ?? []),
			],
			periods: [...(previous?.periods ?? []), ...periods],
			expiresAt: Math.max(previous?.expiresAt ?? 0, expiresAt),
			url: previous?.url ?? alertUrl(alert.url),
		});
	}
	if (entities.length && !alerts.size) {
		throw new Error("GTFS-Realtime feed contained no readable alerts");
	}
	return [...alerts.values()].map(({ selectors, ...alert }) => ({
		...alert,
		...resolveAlertScope(selectors),
	}));
}

export function getServiceAlerts(now = Date.now()): {
	alerts: ServiceAlert[];
	fetchedAt: number;
} | null {
	if (!cache) return null;
	return {
		alerts: cache.alerts.flatMap(({ expiresAt, ...alert }) =>
			expiresAt > now ? [alert] : [],
		),
		fetchedAt: cache.fetchedAt,
	};
}

export async function restoreServiceAlerts(): Promise<void> {
	try {
		const snapshot: AlertSnapshot = await Bun.file(SNAPSHOT_PATH).json();
		if (
			!Number.isFinite(new Date(snapshot.fetchedAt).getTime()) ||
			typeof snapshot.fetchedAt !== "number" ||
			snapshot.fetchedAt <= 0
		) {
			throw new Error("Missing alerts snapshot timestamp");
		}
		cache = {
			alerts: readAlerts(snapshot.feed),
			fetchedAt: snapshot.fetchedAt,
		};
		// Treat a future timestamp as due if the system clock changed.
		if (snapshot.fetchedAt <= Date.now()) {
			nextRefreshAt = snapshot.fetchedAt + REFRESH_INTERVAL_MS;
		}
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
			log.warn("nta.alerts.snapshot_restore_failed", errToMeta(error));
		}
	}
}

async function saveSnapshot(snapshot: AlertSnapshot): Promise<void> {
	const tempPath = `${SNAPSHOT_PATH}.${process.pid}.tmp`;
	try {
		await Bun.write(tempPath, JSON.stringify(snapshot));
		await rename(tempPath, SNAPSHOT_PATH);
	} catch (error) {
		log.warn("nta.alerts.snapshot_write_failed", errToMeta(error));
		await rm(tempPath, { force: true }).catch(() => {});
	}
}

async function refresh(apiKey: string, startedAt: number): Promise<void> {
	try {
		const response = await fetch(NTA_ALERTS_URL, {
			headers: { "x-api-key": apiKey, "Cache-Control": "no-cache" },
			signal: AbortSignal.timeout(5_000),
		});
		if (!response.ok) {
			log.warn("nta.alerts.http_error", { http_status: response.status });
			return;
		}
		const feed: AlertFeed = await response.json();
		const alerts = readAlerts(feed);
		const fetchedAt = Date.now();
		cache = { alerts, fetchedAt };
		nextRefreshAt = startedAt + REFRESH_INTERVAL_MS;
		await saveSnapshot({ fetchedAt, feed });
	} catch (error) {
		log.warn("nta.alerts.fetch_failed", errToMeta(error));
	} finally {
		refreshing = false;
	}
}

// Use an existing TripUpdates polling slot for the less frequent Alerts feed.
export function startServiceAlertRefreshIfDue(now = Date.now()): boolean {
	const apiKey = process.env.NTA_API_KEY;
	if (!apiKey || refreshing || now < nextRefreshAt) return false;
	refreshing = true;
	nextRefreshAt = now + RETRY_INTERVAL_MS;
	void refresh(apiKey, now);
	return true;
}
