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
	if (character === "gift-bus")
		return `<span class="christmas-sound">${christmasArtwork(character, 56)}</span>`;
	return `<button class="christmas-sound" type="button" data-christmas-sound="${character}" aria-label="${label}">${christmasArtwork(character, 56)}</button>`;
}

// Web Audio rather than <audio>, matching halloweenSound.ts: iOS ignores
// HTMLMediaElement.volume, and media elements play through the silent switch
// and pause other apps' audio.
let audioContext: AudioContext | undefined;
let currentSource: AudioBufferSourceNode | undefined;
let generation = 0;
const soundBuffers: Partial<Record<ChristmasCharacter, Promise<AudioBuffer>>> =
	{};

function christmasSoundUrl(character: ChristmasCharacter) {
	return character === "train"
		? "/events/halloween-2026/train-whistle.mp3?v=foley-3320-1"
		: `${CHRISTMAS_ASSETS}/${character}.wav?v=recordings-2`;
}

async function loadChristmasSound(
	context: AudioContext,
	character: ChristmasCharacter,
) {
	const response = await fetch(christmasSoundUrl(character), {
		signal: AbortSignal.timeout(8000),
	});
	if (!response.ok) throw new Error(`Christmas audio: ${response.status}`);
	return context.decodeAudioData(await response.arrayBuffer());
}

export function stopChristmasSound() {
	generation++;
	const source = currentSource;
	currentSource = undefined;
	try {
		source?.stop();
	} catch {
		// The clip already finished.
	}
}

export async function playChristmasSound(character: ChristmasCharacter) {
	if (character === "gift-bus" || typeof AudioContext === "undefined") return;
	stopChristmasSound();
	const token = generation;
	try {
		if (!audioContext || audioContext.state === "closed") {
			audioContext = new AudioContext();
		}
		const context = audioContext;
		// Resume before the first await: iOS only unlocks audio inside the tap.
		if (context.state !== "running") await context.resume();
		soundBuffers[character] ??= loadChristmasSound(context, character);
		let buffer: AudioBuffer;
		try {
			buffer = await soundBuffers[character];
		} catch (error) {
			delete soundBuffers[character]; // Let the next tap retry after a network failure.
			throw error;
		}
		if (token !== generation || context.state !== "running") return;
		const source = context.createBufferSource();
		const volume = context.createGain();
		source.buffer = buffer;
		volume.gain.value = character === "train" ? 0.6 : 1;
		source.connect(volume);
		volume.connect(context.destination);
		source.onended = () => {
			source.disconnect();
			volume.disconnect();
			if (currentSource === source) currentSource = undefined;
		};
		currentSource = source;
		source.start();
	} catch {
		// Audio may be unavailable or blocked; keep the popup usable.
	}
}

export function bindChristmasSound(root: HTMLElement | null | undefined) {
	const button = root?.querySelector<HTMLButtonElement>(
		"button.christmas-sound",
	);
	if (!button) return;
	const character = button.dataset.christmasSound as ChristmasCharacter;
	button.onclick = (event) => {
		event.stopPropagation();
		void playChristmasSound(character);
	};
}
