import { errToMeta, log } from "../logger";
import { getLuasStop, getLuasStopArrivalsOfficialFirst } from "../luas";

import { isInServiceHours } from "../utils";

export async function luasArrivalsResponse(stopId: string): Promise<Response> {
	try {
		if (!getLuasStop(stopId)) {
			return Response.json({ error: "unknown stopId" }, { status: 404 });
		}
		const arrivals = isInServiceHours("luas")
			? await getLuasStopArrivalsOfficialFirst(stopId)
			: [];
		return Response.json(arrivals, {
			headers: {
				"Cache-Control":
					"public, max-age=0, s-maxage=10, stale-while-revalidate=10",
			},
		});
	} catch (err) {
		log.error("http.luas_arrivals.failed", errToMeta(err));
		return Response.json([], { status: 502 });
	}
}
