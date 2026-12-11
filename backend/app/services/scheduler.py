"""
Campaign send scheduler.
Calculates per-recipient scheduled_at times evenly distributed
within the configured window and weekdays.
"""
from datetime import datetime, timedelta, date
from typing import Generator


def _is_workday(d: date, weekdays: set[int]) -> bool:
    return d.isoweekday() in weekdays


def _window_seconds_per_day(window_start, window_end) -> int:
    start_sec = window_start.hour * 3600 + window_start.minute * 60
    end_sec = window_end.hour * 3600 + window_end.minute * 60
    return max(0, end_sec - start_sec)


def generate_send_schedule(
    total: int,
    launch_date: datetime,
    send_by: datetime,
    window_start=None,
    window_end=None,
    weekdays_str: str = "1,2,3,4,5",
) -> list[datetime]:
    """
    Return list of `total` datetime objects evenly spread between
    launch_date and send_by within the daily window.
    """
    from datetime import time as dtime

    ws = window_start or dtime(9, 0)
    we = window_end or dtime(18, 0)
    weekdays = {int(d) for d in weekdays_str.split(",") if d.strip()}

    # Collect available seconds across all eligible days
    slots: list[datetime] = []
    current = launch_date.date()
    end_date = send_by.date()

    while current <= end_date:
        if _is_workday(current, weekdays):
            day_start = datetime.combine(current, ws)
            day_end = datetime.combine(current, we)
            if current == launch_date.date():
                day_start = max(day_start, launch_date)
            if current == end_date:
                day_end = min(day_end, send_by)
            if day_start < day_end:
                slots.append((day_start, day_end))
        current += timedelta(days=1)

    if not slots:
        return [launch_date] * total

    # Total available seconds
    total_secs = sum((e - s).total_seconds() for s, e in slots)
    if total <= 1 or total_secs <= 0:
        return [slots[0][0]] * total

    interval = total_secs / total
    result: list[datetime] = []
    offset = 0.0

    for i in range(total):
        target_sec = offset + i * interval
        # Map target_sec to a slot
        acc = 0.0
        for slot_start, slot_end in slots:
            slot_len = (slot_end - slot_start).total_seconds()
            if target_sec <= acc + slot_len:
                result.append(slot_start + timedelta(seconds=target_sec - acc))
                break
            acc += slot_len
        else:
            result.append(slots[-1][1])

    return result
