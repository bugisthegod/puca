import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("the schedule window includes its boundaries and applies service exceptions", async () => {
	const root = mkdtempSync(join(tmpdir(), "puca-schedule-window-"));
	try {
		await Promise.all([
			Bun.write(
				join(root, "feed_info.txt"),
				"feed_version,feed_start_date\ntest-feed,20261208\n",
			),
			Bun.write(
				join(root, "calendar.txt"),
				[
					"service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date",
					"weekly,0,1,0,0,0,0,0,20261130,20270108",
					"cancelled,1,1,1,1,1,1,1,20261208,20261208",
					"wrong_weekday,1,0,0,0,0,0,0,20261208,20261208",
				].join("\n"),
			),
			Bun.write(
				join(root, "calendar_dates.txt"),
				[
					"service_id,date,exception_type",
					"cancelled,20261208,2",
					"before,20261207,1",
					"first,20261208,1",
					"last,20270106,1",
					"after,20270107,1",
				].join("\n"),
			),
		]);
		const result = Bun.spawnSync(
			[
				"python3",
				"-c",
				"import json, sys; from schedule_window import active_service_ids; print(json.dumps(sorted(active_service_ids(sys.argv[1]))))",
				root,
			],
			{ cwd: fileURLToPath(new URL("../scripts/", import.meta.url)) },
		);
		expect(result.exitCode, result.stderr.toString()).toBe(0);
		expect(result.stdout.toString().trim().split("\n").at(-1)).toBe(
			'["first", "last", "weekly"]',
		);
	} finally {
		rmSync(root, { recursive: true });
	}
});
