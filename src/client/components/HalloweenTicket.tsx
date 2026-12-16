import { Scissors } from "lucide-preact";
import { useEffect, useRef, useState } from "react";
import { CHRISTMAS_ASSETS } from "../christmas";
import { useLocale } from "../i18n";

export default function HalloweenTicket({
	onClose,
	christmas = false,
	onFinish,
}: {
	onClose: () => void;
	christmas?: boolean;
	onFinish?: () => void;
}) {
	const { locale, t } = useLocale();
	const [cutting, setCutting] = useState(false);
	const started = useRef(false);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const src = christmas
		? `${CHRISTMAS_ASSETS}/ticket-${locale}.webp`
		: `/events/halloween-2026/halloween-notice-${locale}.webp`;
	// Only the live notice starts the event; the keepsake ticket just cuts.
	const ctaLabel = !christmas
		? "halloween.archive.cutTicket"
		: onFinish
			? "christmas.cta"
			: "christmas.cutTicket";

	useEffect(() => () => clearTimeout(timer.current), []);

	function startCut() {
		if (started.current) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			onFinish?.();
			return;
		}
		started.current = true;
		setCutting(true);
		// The cut takes 1.8 seconds; leave a short pause before restoring it.
		timer.current = setTimeout(
			() => {
				setCutting(false);
				started.current = false;
				onFinish?.();
			},
			onFinish ? 1800 : 2600,
		);
	}

	return (
		<div
			className={
				christmas
					? "halloween-ticket__frame christmas-ticket"
					: "halloween-ticket__frame"
			}
		>
			<div
				className={`halloween-ticket${cutting ? " halloween-ticket--cutting" : ""}`}
			>
				<img
					className="halloween-ticket__top"
					src={src}
					alt={t(
						christmas ? "christmas.ticketAlt" : "halloween.archive.ticketAlt",
					)}
				/>
				<div className="halloween-ticket__stub" aria-hidden="true">
					<img src={src} alt="" />
				</div>
				{cutting && (
					<Scissors
						className="halloween-ticket__scissors"
						size={22}
						aria-hidden="true"
					/>
				)}
				<button
					type="button"
					className="halloween-ticket__close"
					aria-label={t("about.close")}
					onClick={onClose}
				/>
				<button
					type="button"
					className="halloween-ticket__cta"
					aria-label={t(ctaLabel)}
					disabled={cutting}
					onClick={startCut}
				/>
			</div>
		</div>
	);
}
