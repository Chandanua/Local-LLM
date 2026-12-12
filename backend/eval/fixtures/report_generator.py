#!/usr/bin/env python3
"""
Harborlight Tours booking analysis tool.
"""

import csv
import argparse
import sys
from collections import defaultdict
from pathlib import Path

REQUIRED_COLUMNS = {"departure_id", "route", "passengers", "revenue", "capacity"}

def load_bookings(csv_path: Path):
    """
    Load bookings from a CSV file.

    Parameters
    ----------
    csv_path : Path
        Path to the input CSV file.

    Returns
    -------
    list[dict]
        List of booking records as dictionaries.

    Raises
    ------
    ValueError
        If any required column is missing from the CSV header.
    """
    with csv_path.open(newline="") as f:
        reader = csv.DictReader(f)
        missing = REQUIRED_COLUMNS - set(reader.fieldnames or [])
        if missing:
            raise ValueError(f"Missing required columns: {', '.join(sorted(missing))}")
        return [row for row in reader]

def summarize_by_route(bookings):
    """
    Summarize total passengers and revenue per route.

    Parameters
    ----------
    bookings : list[dict]
        List of booking records.

    Returns
    -------
    dict[str, tuple[int, float]]
        Mapping from route to (total_passengers, total_revenue).
    """
    summary = defaultdict(lambda: [0, 0.0])
    for b in bookings:
        route = b["route"]
        passengers = int(b["passengers"])
        revenue = float(b["revenue"])
        summary[route][0] += passengers
        summary[route][1] += revenue
    return {route: (data[0], data[1]) for route, data in summary.items()}

def detect_overbooking(bookings):
    """
    Detect departures where booked passengers exceed boat capacity.

    Parameters
    ----------
    bookings : list[dict]
        List of booking records.

    Returns
    -------
    list[str]
        List of departure IDs that are overbooked.
    """
    overbooked = []
    for b in bookings:
        departure_id = b["departure_id"]
        passengers = int(b["passengers"])
        capacity = int(b["capacity"])
        if passengers > capacity:
            overbooked.append(departure_id)
    return overbooked

def export_summary_csv(summary, output_path: Path):
    """
    Export the route summary to a CSV file.

    Parameters
    ----------
    summary : dict[str, tuple[int, float]]
        Route summary mapping.
    output_path : Path
        Path to the output CSV file.
    """
    with output_path.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["route", "total_passengers", "total_revenue"])
        for route, (passengers, revenue) in sorted(summary.items()):
            writer.writerow([route, passengers, f"{revenue:.2f}"])

def main():
    """
    Main entry point: parse arguments, process bookings, and export summary.
    """
    parser = argparse.ArgumentParser(description="Harborlight Tours booking analyzer")
    parser.add_argument("input_file", type=Path, help="Path to input bookings CSV")
    parser.add_argument("output_file", type=Path, help="Path to output summary CSV")
    args = parser.parse_args()

    try:
        bookings = load_bookings(args.input_file)
    except ValueError as e:
        sys.exit(f"Error loading bookings: {e}")

    summary = summarize_by_route(bookings)
    overbooked = detect_overbooking(bookings)

    export_summary_csv(summary, args.output_file)

    print(f"Processed {len(bookings)} bookings.")
    print(f"Summary written to {args.output_file}")
    if overbooked:
        print(f"Overbooked departures: {', '.join(overbooked)}")
    else:
        print("No overbooked departures detected.")

if __name__ == "__main__":
    main()
