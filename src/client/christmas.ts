export const CHRISTMAS_ASSETS = "/events/christmas-2026";

export const CHRISTMAS_BUS_ART = [
	"gift-bus",
	"reindeer",
	"sleigh",
	"gingerbread",
	"snowman",
] as const;
export type ChristmasCharacter = (typeof CHRISTMAS_BUS_ART)[number] | "train";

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
		// Audio may be unavailable or blocked; keep the card usable.
	}
}
