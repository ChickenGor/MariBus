"""Expand GTFS headway templates only inside a caller's requested window."""
import math


def instances(row, periods, base_seconds, start, end, parse_time):
    departure, arrival = parse_time(row.get('departure_time')), parse_time(row.get('arrival_time'))
    if base_seconds is None or departure is None or arrival is None or arrival < departure:
        return
    board_offset = departure - base_seconds
    seen = set()
    for period in periods:
        first, last = parse_time(period['start_time']), parse_time(period['end_time'])
        try:
            headway = int(period['headway_secs'])
        except (TypeError, ValueError):
            continue
        if first is None or last is None or last <= first or headway <= 0:
            continue
        # end_time is exclusive at the FIRST stop, not at the boarding stop.
        index = max(0, math.ceil((start - board_offset - first) / headway))
        trip_start = first + index * headway
        while trip_start < last and trip_start + board_offset <= end:
            board = trip_start + board_offset
            if board not in seen:
                seen.add(board)
                yield {**row, 'departure_time': board, 'arrival_time': board + arrival - departure,
                       'timing_source': 'scheduled' if str(period.get('exact_times') or '0') == '1' else 'frequency_estimate',
                       'headway_seconds': headway}
            trip_start += headway


def journey_timing(*rows):
    estimated = any(row.get('timing_source') == 'frequency_estimate' for row in rows)
    return {'timing_source': 'frequency_estimate' if estimated else 'scheduled',
            'headway_seconds': max((row.get('headway_seconds', 0) for row in rows), default=0)}
