import { CHRISTMAS_ASSETS, christmasActive } from "../christmas";

export default function ChristmasSleepingPuca() {
	if (!christmasActive) return null;
	return (
		<img
			className="christmas-sleeping-puca"
			src={`${CHRISTMAS_ASSETS}/sleeping.webp`}
			width={64}
			height={43}
			alt=""
		/>
	);
}
