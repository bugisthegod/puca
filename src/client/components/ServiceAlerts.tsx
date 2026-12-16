import { Bell, ChevronDown, X } from "lucide-preact";
import {
	memo,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	ALERTS_UPDATED_AT_HEADER,
	type AlertMode,
	type ServiceAlert,
} from "../../serviceAlerts";
import { useBackToClose } from "../hooks/useBackToClose";
import { type Locale, useLocale } from "../i18n";
import {
	type AlertSelection,
	formatAlertDescription,
	matchesAlertTarget,
	relevantAlertPeriod,
} from "../serviceAlerts";

const SEEN_KEY = "puca:seen-service-alerts";
const CHECK_INTERVAL_MS = 60_000;
const MODES = ["all", "train", "bus", "luas"] as const;
type ModeFilter = (typeof MODES)[number];
const TIME_RANGE =
	/(\b\d{1,2}:\d{2}(?:\s*hrs?\b)?[ \t]*[-–—][ \t]*\d{1,2}:\d{2}(?:\s*hrs?\b)?)/gi;

const dates = {
	en: new Intl.DateTimeFormat("en-IE", {
		dateStyle: "medium",
		timeZone: "Europe/Dublin",
	}),
	zh: new Intl.DateTimeFormat("zh-CN", {
		dateStyle: "medium",
		timeZone: "Europe/Dublin",
	}),
};
const updateTimes = {
	en: new Intl.DateTimeFormat("en-IE", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: "Europe/Dublin",
	}),
	zh: new Intl.DateTimeFormat("zh-CN", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: "Europe/Dublin",
	}),
};

type FetchedAlerts = {
	alerts: ServiceAlert[];
	updatedAt: string | null;
};

function alertPeriodLabel(alert: ServiceAlert, locale: Locale): string | null {
	const period = relevantAlertPeriod(alert.periods ?? []);
	if (!period) return null;
	const { start, end } = period;
	const date = dates[locale];
	if (start !== null && end !== null) return date.formatRange(start, end);
	if (start !== null) return date.format(start);
	if (end !== null) return date.format(end);
	return null;
}

function modeLabel(
	mode: ModeFilter | "general",
	t: ReturnType<typeof useLocale>["t"],
): string {
	if (mode === "all" || mode === "general") return t(`alerts.filter.${mode}`);
	return t(`info.mode.${mode}`);
}

function listedModes(
	modes: AlertMode[] | undefined,
): (AlertMode | "general")[] {
	// Older app responses omit scope metadata altogether.
	if (!modes) return [];
	return modes.length ? modes : ["general"];
}

function readSeenAlerts(): string[] {
	try {
		const ids: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
		if (Array.isArray(ids)) return ids.filter((id) => typeof id === "string");
	} catch {}
	return [];
}

export default function ServiceAlerts({
	selection,
}: {
	selection: AlertSelection;
}) {
	const { t } = useLocale();
	const [snapshot, setSnapshot] = useState<FetchedAlerts | null>(null);
	const [open, setOpen] = useState(false);
	const [openedSnapshot, setOpenedSnapshot] = useState<FetchedAlerts | null>(
		null,
	);
	const [failed, setFailed] = useState(false);
	const [seen, setSeen] = useState(readSeenAlerts);
	const request = useRef<AbortController | null>(null);

	const refresh = useCallback(async () => {
		if (request.current) return;
		const controller = new AbortController();
		request.current = controller;
		try {
			const response = await fetch("/api/gtfsr/alerts", {
				signal: AbortSignal.any([
					controller.signal,
					AbortSignal.timeout(10_000),
				]),
			});
			if (!response.ok) throw new Error("Could not load service alerts");
			const alerts: ServiceAlert[] = await response.json();
			const updatedAt = response.headers.get(ALERTS_UPDATED_AT_HEADER);
			if (controller.signal.aborted) return;
			setSnapshot({
				alerts,
				updatedAt:
					updatedAt && Number.isFinite(Date.parse(updatedAt))
						? updatedAt
						: null,
			});
			setFailed(false);
		} catch {
			if (!controller.signal.aborted) setFailed(true);
		} finally {
			if (request.current === controller) request.current = null;
		}
	}, []);

	useEffect(() => {
		const refreshWhenVisible = () => {
			if (!document.hidden) void refresh();
		};
		const syncSeen = (event: StorageEvent) => {
			if (event.key === SEEN_KEY || event.key === null) {
				setSeen(readSeenAlerts());
			}
		};
		refreshWhenVisible();
		const timer = window.setInterval(refreshWhenVisible, CHECK_INTERVAL_MS);
		document.addEventListener("visibilitychange", refreshWhenVisible);
		window.addEventListener("storage", syncSeen);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", refreshWhenVisible);
			window.removeEventListener("storage", syncSeen);
			request.current?.abort();
			request.current = null;
		};
	}, [refresh]);

	const displayed = openedSnapshot ?? snapshot;
	const unread = snapshot?.alerts.some(({ id }) => !seen.includes(id)) ?? false;
	const label = t(unread ? "alerts.unread" : "alerts.title");

	function closeAlerts() {
		if (displayed?.alerts.length) {
			const ids = [
				...new Set([
					...displayed.alerts.map(({ id }) => id),
					...seen,
					...readSeenAlerts(),
				]),
			].slice(0, Math.max(256, displayed.alerts.length));
			setSeen(ids);
			try {
				localStorage.setItem(SEEN_KEY, JSON.stringify(ids));
			} catch {}
		}
		setOpen(false);
	}

	return (
		<>
			<button
				className="fab alerts-fab"
				type="button"
				aria-label={label}
				title={label}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => {
					setOpenedSnapshot(snapshot);
					setOpen(true);
					if (!snapshot) setFailed(false);
					void refresh();
				}}
			>
				<Bell size={20} strokeWidth={1.75} aria-hidden="true" />
				{unread && <span className="fab__badge" aria-hidden="true" />}
			</button>
			{open && (
				<AlertsDialog
					alerts={displayed?.alerts ?? null}
					updatedAt={displayed?.updatedAt ?? null}
					failed={failed}
					selection={selection}
					onClose={closeAlerts}
				/>
			)}
		</>
	);
}

function AlertsDialog({
	alerts,
	updatedAt,
	failed,
	selection,
	onClose,
}: {
	alerts: ServiceAlert[] | null;
	updatedAt: string | null;
	failed: boolean;
	selection: AlertSelection;
	onClose: () => void;
}) {
	const { locale, t } = useLocale();
	const [mode, setMode] = useState<ModeFilter>("all");
	const [expandedId, setExpandedId] = useState<string | null>(null);
	const dialogRef = useRef<HTMLDialogElement>(null);
	const scrollRef = useRef<HTMLDivElement>(null);
	const titleAnchor = useRef<ResizeObserver | null>(null);
	useBackToClose(onClose);
	useLayoutEffect(() => {
		const dialog = dialogRef.current;
		dialog?.showModal();
		return () => {
			titleAnchor.current?.disconnect();
			dialog?.close();
		};
	}, []);

	const toggleAlert = useCallback((id: string, button: HTMLButtonElement) => {
		titleAnchor.current?.disconnect();
		const scroll = scrollRef.current;
		const previous = scroll?.querySelector<HTMLButtonElement>(
			'.alerts-card__toggle[aria-expanded="true"]',
		);
		const previousPanel = document.getElementById(
			previous?.getAttribute("aria-controls") ?? "",
		);
		if (
			scroll?.scrollTop &&
			previousPanel &&
			previous &&
			previous.compareDocumentPosition(button) &
				Node.DOCUMENT_POSITION_FOLLOWING
		) {
			const top = button.getBoundingClientRect().top;
			const observer = new ResizeObserver(([entry]) => {
				scroll.scrollTop += button.getBoundingClientRect().top - top;
				if (!entry?.contentRect.height || scroll.scrollTop === 0)
					observer.disconnect();
			});
			titleAnchor.current = observer;
			observer.observe(previousPanel);
		}
		setExpandedId((current) => (current === id ? null : id));
	}, []);

	const modes = new Set(alerts?.flatMap((alert) => alert.modes ?? []));
	const cards = (alerts ?? [])
		.filter((alert) => mode === "all" || alert.modes?.includes(mode))
		.map((alert) => ({
			alert,
			relevant:
				alert.targets?.some((target) =>
					matchesAlertTarget(target, selection),
				) ?? false,
		}))
		.sort((a, b) => Number(b.relevant) - Number(a.relevant));

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: this click handles the backdrop only; Escape and the close button handle keyboard dismissal.
		<dialog
			ref={dialogRef}
			className="about-modal alerts-dialog"
			aria-labelledby="alerts-title"
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onClick={(event) => {
				if (event.target !== event.currentTarget) return;
				const { left, right, top, bottom } =
					event.currentTarget.getBoundingClientRect();
				if (
					event.clientX < left ||
					event.clientX > right ||
					event.clientY < top ||
					event.clientY > bottom
				)
					onClose();
			}}
		>
			<header className="alerts-dialog__header">
				<h2 id="alerts-title">{t("alerts.title")}</h2>
				<a
					href="https://www.nationaltransport.ie/"
					target="_blank"
					rel="noopener noreferrer"
				>
					National Transport Authority
				</a>
				{updatedAt && (
					<p className="alerts-dialog__updated">
						{t("alerts.updated")}{" "}
						<time dateTime={updatedAt}>
							{updateTimes[locale].format(new Date(updatedAt))}
						</time>
					</p>
				)}
				<button
					type="button"
					className="about-modal__close"
					aria-label={t("about.close")}
					onClick={onClose}
				>
					<X size={16} aria-hidden="true" />
				</button>
			</header>
			{modes.size > 0 && (
				<div className="alerts-dialog__filters">
					<fieldset
						className="alerts-dialog__modes"
						aria-label={t("alerts.filter.mode")}
					>
						{MODES.filter((item) => item === "all" || modes.has(item)).map(
							(item) => (
								<button
									key={item}
									type="button"
									aria-pressed={mode === item}
									onClick={() => {
										setMode(item);
										if (item !== mode) setExpandedId(null);
										titleAnchor.current?.disconnect();
										scrollRef.current?.scrollTo(0, 0);
									}}
								>
									{modeLabel(item, t)}
								</button>
							),
						)}
					</fieldset>
				</div>
			)}
			<div
				ref={scrollRef}
				className="about-modal__scroll alerts-dialog__scroll"
			>
				{alerts?.length ? (
					cards.length ? (
						cards.map(({ alert, relevant }) => (
							<AlertCard
								key={alert.id}
								alert={alert}
								relevant={relevant}
								expanded={expandedId === alert.id}
								onToggle={toggleAlert}
							/>
						))
					) : (
						<p className="alerts-dialog__status" role="status">
							{t("alerts.filter.empty")}
						</p>
					)
				) : (
					<p className="alerts-dialog__status" role="status">
						{t(
							alerts
								? "alerts.empty"
								: failed
									? "alerts.error"
									: "alerts.loading",
						)}
					</p>
				)}
			</div>
		</dialog>
	);
}

const AlertCard = memo(function AlertCard({
	alert,
	relevant,
	expanded,
	onToggle,
}: {
	alert: ServiceAlert;
	relevant: boolean;
	expanded: boolean;
	onToggle: (id: string, button: HTMLButtonElement) => void;
}) {
	const { locale, t } = useLocale();
	const period = alertPeriodLabel(alert, locale);
	const places = [...(alert.routeNames ?? []), ...(alert.stopNames ?? [])];
	const tags = [
		...listedModes(alert.modes).map((mode) => modeLabel(mode, t)),
		...(alert.regions ?? []).map((region) => t(`alerts.region.${region}`)),
	];
	const title = alert.title || t("alerts.title");
	const paragraphs = useMemo(
		() => formatAlertDescription(alert.description),
		[alert.description],
	);
	if (
		!alert.description &&
		!alert.url &&
		!relevant &&
		!tags.length &&
		!places.length &&
		!period
	) {
		return (
			<article className="alerts-card alerts-card--plain">
				<h3>{title}</h3>
			</article>
		);
	}
	const panelId = `puca-alert-${alert.id}`;
	return (
		<article className="alerts-card">
			<h3>
				<button
					type="button"
					className="alerts-card__toggle"
					aria-controls={panelId}
					aria-expanded={expanded}
					onClick={(event) => onToggle(alert.id, event.currentTarget)}
				>
					<span>{title}</span>
					<ChevronDown
						className="alerts-card__chevron"
						size={16}
						aria-hidden="true"
					/>
				</button>
			</h3>
			<div id={panelId} className="alerts-card__content" inert={!expanded}>
				<div className="alerts-card__clip">
					<div className="alerts-card__body">
						{(relevant || tags.length > 0) && (
							<div className="alerts-card__tags">
								{relevant && (
									<span className="alerts-card__relevant">
										{t("alerts.relevant")}
									</span>
								)}
								{tags.map((tag) => (
									<span key={tag}>{tag}</span>
								))}
							</div>
						)}
						{places.length > 0 && (
							<p className="alerts-card__places">{places.join(" · ")}</p>
						)}
						{period && (
							<p className="alerts-card__period">
								{t("alerts.period", { date: period })}
							</p>
						)}
						{paragraphs.map((paragraph, index) => (
							<p
								key={`${index}-${paragraph}`}
								className={
									paragraph === "Morning" || paragraph === "Evening"
										? "alerts-card__body-heading"
										: paragraph.startsWith("•")
											? "alerts-card__body-bullet"
											: undefined
								}
							>
								{paragraph.split(TIME_RANGE).map((part, partIndex) =>
									partIndex % 2 === 0 ? (
										part
									) : (
										<span
											className="alerts-card__time-range"
											key={`${partIndex}-${part}`}
										>
											{part}
										</span>
									),
								)}
							</p>
						))}
						{alert.url && (
							<a href={alert.url} target="_blank" rel="noopener noreferrer">
								{t("alerts.details.source")}
							</a>
						)}
					</div>
				</div>
			</div>
		</article>
	);
});
