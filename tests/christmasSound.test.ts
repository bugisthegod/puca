import { afterEach, beforeEach, describe, expect, test } from "bun:test";

class FakeSource {
	buffer: unknown;
	onended?: () => void;
	started = false;
	stopped = false;
	connect() {}
	disconnect() {}
	start() {
		this.started = true;
	}
	stop() {
		this.stopped = true;
	}
}

class FakeContext {
	static instances: FakeContext[] = [];
	state = "suspended";
	destination = {};
	sources: FakeSource[] = [];
	gains: { gain: { value: number } }[] = [];
	constructor() {
		FakeContext.instances.push(this);
	}
	async resume() {
		this.state = "running";
	}
	async decodeAudioData() {
		return { duration: 1 };
	}
	createBufferSource() {
		const source = new FakeSource();
		this.sources.push(source);
		return source;
	}
	createGain() {
		const node = { gain: { value: 1 }, connect() {}, disconnect() {} };
		this.gains.push(node);
		return node;
	}
}

async function christmas() {
	delete require.cache[require.resolve("../src/client/christmas.ts")];
	return import("../src/client/christmas");
}

const originalAudio = Object.getOwnPropertyDescriptor(
	globalThis,
	"AudioContext",
);
const originalFetch = globalThis.fetch;
let urls: string[] = [];

beforeEach(() => {
	FakeContext.instances = [];
	urls = [];
	Object.defineProperty(globalThis, "AudioContext", {
		configurable: true,
		writable: true,
		value: FakeContext,
	});
	globalThis.fetch = (async (url: string) => {
		urls.push(url);
		return new Response(new Uint8Array([1, 2]));
	}) as unknown as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	if (originalAudio)
		Object.defineProperty(globalThis, "AudioContext", originalAudio);
	else Reflect.deleteProperty(globalThis, "AudioContext");
});

describe("Christmas character sounds", () => {
	test("the train whistle is turned down through Web Audio", async () => {
		const { playChristmasSound } = await christmas();
		await playChristmasSound("train");
		await playChristmasSound("sleigh");
		const context = FakeContext.instances[0]!;
		expect(FakeContext.instances).toHaveLength(1);
		expect(urls).toEqual([
			"/events/halloween-2026/train-whistle.mp3?v=foley-3320-1",
			"/events/christmas-2026/sleigh.wav?v=recordings-2",
		]);
		expect(context.gains.map((node) => node.gain.value)).toEqual([0.6, 1]);
	});

	test("tapping another character stops the clip that is playing", async () => {
		const { playChristmasSound } = await christmas();
		await playChristmasSound("reindeer");
		await playChristmasSound("snowman");
		const [reindeer, snowman] = FakeContext.instances[0]!.sources;
		expect(reindeer?.stopped).toBe(true);
		expect(snowman?.started).toBe(true);
		expect(snowman?.stopped).toBe(false);
	});

	test("the gift bus is static artwork with no recording", async () => {
		const { christmasSoundButton, playChristmasSound } = await christmas();
		const art = christmasSoundButton("gift-bus", "Play");
		expect(art).toContain("gift-bus.webp");
		expect(art).not.toContain("<button");
		await playChristmasSound("gift-bus");
		expect(urls).toHaveLength(0);
	});

	test("recordings are fetched once and replayed from memory", async () => {
		const { playChristmasSound } = await christmas();
		await playChristmasSound("snowman");
		await playChristmasSound("snowman");
		expect(urls).toHaveLength(1);
		expect(FakeContext.instances[0]!.sources).toHaveLength(2);
	});

	test("stopping while a recording loads keeps it from playing late", async () => {
		let resolveFetch!: (response: Response) => void;
		let fetchStarted!: () => void;
		const started = new Promise<void>((resolve) => {
			fetchStarted = resolve;
		});
		globalThis.fetch = (() => {
			fetchStarted();
			return new Promise<Response>((resolve) => {
				resolveFetch = resolve;
			});
		}) as unknown as typeof fetch;
		const { playChristmasSound, stopChristmasSound } = await christmas();
		const pending = playChristmasSound("gingerbread");
		await started;
		stopChristmasSound();
		resolveFetch(new Response(new Uint8Array([1, 2])));
		await pending;
		expect(FakeContext.instances[0]!.sources).toHaveLength(0);
	});

	test("a failed download can be retried on the next tap", async () => {
		let fail = true;
		globalThis.fetch = (async (url: string) => {
			urls.push(url);
			if (fail) throw new DOMException("Timed out", "TimeoutError");
			return new Response(new Uint8Array([1, 2]));
		}) as unknown as typeof fetch;
		const { playChristmasSound } = await christmas();
		await playChristmasSound("sleigh");
		expect(FakeContext.instances[0]!.sources).toHaveLength(0);
		fail = false;
		await playChristmasSound("sleigh");
		expect(urls).toHaveLength(2);
		expect(FakeContext.instances[0]!.sources).toHaveLength(1);
	});
});
