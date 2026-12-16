import { useLayoutEffect, useRef } from "react";
import { useBackToClose } from "../hooks/useBackToClose";
import { useLocale } from "../i18n";
import HalloweenTicket from "./HalloweenTicket";

export default function ChristmasNotice({
	onClose,
	onStart,
}: {
	onClose: () => void;
	onStart: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const { t } = useLocale();
	useBackToClose(onClose);
	useLayoutEffect(() => {
		const element = dialog.current;
		element?.showModal();
		return () => element?.close();
	}, []);

	return (
		<dialog
			ref={dialog}
			className="christmas-notice"
			aria-label={t("christmas.title")}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
		>
			<HalloweenTicket christmas onClose={onClose} onFinish={onStart} />
		</dialog>
	);
}
