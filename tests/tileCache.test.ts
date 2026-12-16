import { expect, test } from "bun:test";
import { runInNewContext } from "node:vm";

test("the service worker handles CARTO tile requests with a single public key", async () => {
	const script = await Bun.file(
		new URL("../public/sw.js", import.meta.url),
	).text();
	const isTileRequest = runInNewContext(`${script}\nisTileRequest`, {
		self: { addEventListener() {} },
	}) as (url: URL) => boolean;
	const tile =
		"https://a.basemaps.cartocdn.com/rastertiles/voyager/10/504/337.png";
	for (const query of ["", "?key=example"]) {
		expect(isTileRequest(new URL(tile + query))).toBe(true);
		const dark = tile.replace("rastertiles/voyager", "dark_all");
		expect(isTileRequest(new URL(dark + query))).toBe(true);
	}
	for (const query of ["?key=", "?key=a&key=b", "?other=b", "?key=a&other=b"])
		expect(isTileRequest(new URL(tile + query))).toBe(false);
	expect(
		isTileRequest(
			new URL("https://tiles.openrailwaymap.org/standard/10/504/337.png?key=a"),
		),
	).toBe(false);
});
