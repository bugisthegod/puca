import { expect, mock, test } from "bun:test";
import { runInNewContext } from "node:vm";

test("the service worker leaves audio byte ranges to the browser", async () => {
	const origin = "https://puca.test";
	const audioUrl = `${origin}/events/christmas-2026/sleigh.wav?v=recordings-2`;
	const script = await Bun.file(
		new URL("../public/sw.js", import.meta.url),
	).text();
	const cachedAudio = new Response("cached full audio");
	const match = mock(async () => cachedAudio);
	type FetchEvent = {
		request: Request;
		respondWith: (response: Promise<Response>) => void;
	};
	const listeners = new Map<string, (event: FetchEvent) => void>();
	runInNewContext(script, {
		URL,
		self: {
			location: { origin },
			addEventListener: (name: string, listener: (event: FetchEvent) => void) =>
				listeners.set(name, listener),
		},
		caches: { match },
	});

	const handleFetch = listeners.get("fetch");
	if (!handleFetch) throw new Error("The service worker has no fetch listener");
	const respondWith = mock((_response: Promise<Response>) => {});

	handleFetch({
		request: new Request(audioUrl, { headers: { Range: "bytes=0-1" } }),
		respondWith,
	});
	expect(respondWith).not.toHaveBeenCalled();
	expect(match).not.toHaveBeenCalled();

	handleFetch({ request: new Request(audioUrl), respondWith });
	expect(respondWith).toHaveBeenCalledTimes(1);
	expect(await respondWith.mock.calls[0]?.[0]).toBe(cachedAudio);
});
