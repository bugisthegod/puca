<p align="center">
  <img src="public/icon.svg" alt="Púca logo" width="96" height="96">
</p>

<h1 align="center">Púca</h1>

<p align="center">
  Real-time bus, train, and Luas tracker for Ireland — a shapeshifting spirit of Irish folklore watching services flit across the island.
</p>

<p align="center">
  Live at <a href="https://puca.dev">puca.dev</a>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="License: Apache-2.0">
  <img src="https://img.shields.io/badge/runtime-Bun-000000" alt="Runtime: Bun">
</p>

<p align="center">
  <img src="docs/puca-mobile-train.png" alt="Púca mobile map showing live trains around Dublin" width="260">
  <img src="docs/puca-mobile-bus.png" alt="Púca mobile map showing live buses in Dublin" width="260">
  <img src="docs/puca-mobile-luas.png" alt="Púca mobile map showing Luas stops in Dublin" width="260">
</p>

Púca is a vehicle-centric PWA for Irish public transport. It shows live positions for Dublin Bus, Bus Éireann, Go-Ahead, and Irish Rail trains on a map, plus Luas stop search and timetable-based arrivals for the moment you are already waiting nearby.

It is not a journey planner, ticketing product, or transport marketplace. The core question is simple:

> Where is my bus, train, or tram right now?

## Features

- Live bus positions from NTA GTFS-Realtime feeds.
- Live train positions and station movement data from Irish Rail.
- Luas stop search and timetable-based arrivals for Green and Red Line stops.
- Route filtering, stop search, stop arrivals, and focused bus tracking.
- Train station-to-station search with focused train tracking where live position data exists.
- Favorites for bus routes, bus stops, train searches, and Luas stops.
- Offline/PWA shell with English and Chinese UI.

## How it works

NTA GTFS static feeds are processed offline by Python scripts into route geometry
JSON and SQLite schedule databases. The Bun server polls NTA GTFS-Realtime in
the background (Vehicles every 35s, TripUpdates every 75s), warming an in-memory
cache of live vehicle positions and arrival predictions; Irish Rail data is
fetched on demand behind a short-TTL in-memory cache. Púca displays live services from
05:00 until midnight, Dublin time, for all three transport modes.

The browser fetches this cache and renders bus and train markers on a Leaflet map,
computing route projections and stop arrival estimates client-side from the
pre-generated GTFS schedule data. Luas uses generated static timetable and stop
data for arrival context; it is not presented as GPS-tracked vehicle movement.

## Stack

- **Runtime**: Bun with `Bun.serve()`
- **Frontend**: Preact + TypeScript
- **Map**: Leaflet + `leaflet.markercluster`
- **Data**: NTA/TFI GTFS, GTFS-Realtime, and Irish Rail APIs
- **Hosting**: Fly.io

## Develop

Prerequisites:

- Bun 1.3 or newer.
- Python 3 for GTFS data-generation scripts.
- An NTA API key from [developer.nationaltransport.ie](https://developer.nationaltransport.ie/).

Install dependencies:

```bash
bun install
```

Create a local environment file:

```bash
cp .env.example .env
```

Then set `NTA_API_KEY` in `.env`.

Set `PUBLIC_CARTO_API_KEY` to your [CARTO Basemaps key](https://www.carto.com/basemaps/apikey/)
to remove the basemap watermark. This key is included in browser tile requests;
restrict allowed websites in the CARTO dashboard to your production domain and
local development address. Restart the dev server after changing it.

For Fly.io, set the same variable before deploying the updated app:

```bash
fly secrets set --stage PUBLIC_CARTO_API_KEY='YOUR_KEY' -a puca
```

Release the staged setting through **Actions → CI / Deploy → Run workflow** on
**main**. Enable **replace_schedules** for a schedule repair, as described in
[the release runbook](docs/fly-schedule-db-update.md).

Run locally:

```bash
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

Useful checks:

```bash
bun run check
```

Build:

```bash
bun run build
```

## Data

Schedule data is generated from GTFS static feeds (stored in `gtfs/`, gitignored).

| Command | What it does |
|---------|-------------|
| `bun run db:check` | Download the latest NTA GTFS zip and validate feed versions |
| `bun run db:generate` | Build SQLite schedule DBs from GTFS for all operators |
| `bun run json:generate` | Generate route geometry, stop lookup, train shape, and Luas timetable JSON for the frontend |

Generated files land in `src/data/` — JSON is committed to the repo, SQLite DBs
are gitignored and stored on a Fly volume at `/data` in production.

Operational notes live in [docs/](docs/). Project maintenance context lives in [PROJECT_NOTES.md](PROJECT_NOTES.md).

## Contributions

Púca is maintained as a personal open-source project. External pull requests are not accepted at this time, but issues and bug reports are welcome.

## Security

See [SECURITY.md](SECURITY.md) for how to report vulnerabilities.

## License

Púca's original source code is licensed under the Apache License 2.0.
See [LICENSE](LICENSE). Transit data, map tiles, and other third-party materials
remain subject to their respective providers' terms and licenses.
