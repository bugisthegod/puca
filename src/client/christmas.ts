import type { BusOperator, BusVehicle } from "../types";

export const CHRISTMAS_ASSETS = "/events/christmas-2026";
export const CHRISTMAS_START = Date.UTC(2026, 11, 12);
export const CHRISTMAS_END = Date.UTC(2026, 11, 27);
export const CHRISTMAS_SEEN_KEY = "puca-christmas-2026-seen";

export const CHRISTMAS_BUS_ART = [
	"gift-bus",
	"reindeer",
	"sleigh",
	"gingerbread",
	"snowman",
] as const;
export type ChristmasCharacter = (typeof CHRISTMAS_BUS_ART)[number] | "train";

// Keep artwork consistent for the life of the current page and its map markers.
const openedAt = Date.now();
export const christmasActive =
	openedAt >= CHRISTMAS_START && openedAt < CHRISTMAS_END;
export const christmasAvailable = openedAt >= CHRISTMAS_START;

export function busChristmasCharacter(bus: BusVehicle, operator: BusOperator) {
	const identity = `${operator}:${bus.label || bus.tripId}`;
	let hash = 2166136261;
	for (const character of identity) {
		hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
	}
	return (
		CHRISTMAS_BUS_ART[(hash >>> 0) % CHRISTMAS_BUS_ART.length] ?? "gift-bus"
	);
}

export function christmasArtwork(character: ChristmasCharacter, size: number) {
	return `<img src="${CHRISTMAS_ASSETS}/${character}.webp" width="${size}" height="${size}" alt="" aria-hidden="true" draggable="false" />`;
}

export function christmasSoundButton(
	character: ChristmasCharacter,
	label: string,
) {
	return `<button class="christmas-sound" type="button" data-christmas-sound="${character}" aria-label="${label}">${christmasArtwork(character, 56)}</button>`;
}

let currentSound: HTMLAudioElement | undefined;

export function stopChristmasSound() {
	currentSound?.pause();
	currentSound = undefined;
}

export async function playChristmasSound(character: ChristmasCharacter) {
	if (typeof Audio === "undefined") return;
	stopChristmasSound();
	const url =
		character === "train"
			? "/events/halloween-2026/train-whistle.mp3?v=foley-3320-1"
			: `${CHRISTMAS_ASSETS}/${character}.wav?v=recordings-2`;
	const sound = new Audio(url);
	currentSound = sound;
	if (character === "train") sound.volume = 0.6;
	const release = () => {
		if (currentSound === sound) currentSound = undefined;
	};
	sound.onended = release;
	try {
		await sound.play();
	} catch {
		// Switching characters can interrupt a pending play request.
		release();
	}
}

export function bindChristmasSound(root: HTMLElement | null | undefined) {
	const button = root?.querySelector<HTMLButtonElement>(".christmas-sound");
	if (!button) return;
	const character = button.dataset.christmasSound as ChristmasCharacter;
	button.onclick = (event) => {
		event.stopPropagation();
		void playChristmasSound(character);
	};
}
