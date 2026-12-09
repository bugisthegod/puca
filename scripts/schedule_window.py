"""Select GTFS services that run in the bus database's rolling date window."""

import csv
from datetime import date, datetime, timedelta
from pathlib import Path

from verify_schedule_feed import read_feed

SCHEDULE_DAYS = 30
WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")


def parse_service_date(value: str) -> date:
    return datetime.strptime(value, "%Y%m%d").date()


def active_service_ids(gtfs_dir: str) -> set[str]:
    gtfs = Path(gtfs_dir)
    feed = read_feed(gtfs / "feed_info.txt")
    # Keep builds of the same archived feed reproducible.
    first = parse_service_date(feed["feed_start_date"])
    window = [first + timedelta(days=i) for i in range(SCHEDULE_DAYS)]
    last = window[-1]

    calendar = gtfs / "calendar.txt"
    exceptions = gtfs / "calendar_dates.txt"
    if not calendar.is_file() and not exceptions.is_file():
        raise ValueError(f"No GTFS service calendar in {gtfs}")

    active_dates = {}
    if calendar.is_file():
        with calendar.open(newline="", encoding="utf-8-sig") as source:
            for row in csv.DictReader(source):
                start = parse_service_date(row["start_date"])
                end = parse_service_date(row["end_date"])
                active_dates[row["service_id"]] = {
                    day for day in window
                    if start <= day <= end and row[WEEKDAYS[day.weekday()]] == "1"
                }

    if exceptions.is_file():
        with exceptions.open(newline="", encoding="utf-8-sig") as source:
            for row in csv.DictReader(source):
                day = parse_service_date(row["date"])
                if not first <= day <= last:
                    continue
                service_dates = active_dates.setdefault(row["service_id"], set())
                if row["exception_type"] == "1":
                    service_dates.add(day)
                elif row["exception_type"] == "2":
                    service_dates.discard(day)

    active = {service_id for service_id, days in active_dates.items() if days}
    print(f"Schedule window: {first} to {last} (inclusive), {len(active):,} active services")
    return active
