# Data dictionary

One CSV per dataset (open in Google Sheets, export back to CSV). Every record has a date and time.
**Never** put personal UPI IDs, phone numbers or faces in anything shared; blur screenshots before saving.
Times are 24 h `HH:MM`; dates `YYYY-MM-DD`; money in whole rupees unless stated.

## fare_quotes.csv — Shruti + all, due Jan 3 (~540 quotes)
Open Rapido / Uber / Ola from VIT, read the quoted price, do **not** book.
| column | meaning |
| --- | --- |
| quote_id | running number |
| collected_at | `YYYY-MM-DD HH:MM` when the quote was shown |
| collector | first name |
| route_from / route_to | place names as in places_verification.csv (start is usually "VIT") |
| km | distance shown by the app (or Google Maps if the app hides it) |
| vehicle | `bike`, `auto` or `cab` |
| app | `rapido`, `uber`, `ola` |
| price_inr | quoted price |
| surge_shown | `yes` / `no` |
| rainy | `yes` if it was raining at the time |
| screenshot_file | file name of the (blurred) screenshot |
Target: 30 routes × 3 vehicles × 6 PM and 9:30 PM, weekday and weekend.

## travel_times.csv — Shruti, due Jan 3 (150 ranges)
Google Maps → Directions → "Depart at".
| column | meaning |
| --- | --- |
| depart_slot | `17:00`, `19:00` or `21:00` |
| weekday_or_weekend | `weekday` / `weekend` |
| low_min / high_min | the "typically 25–40 min" range Maps shows |
| source | `gmaps` |

## places_verification.csv — Shubham, due Jan 10 (25 places)
Starts from `supabase/seed.sql` (all unverified). One row per place; leave a day blank if closed.
`veg` / `jain`: `yes` only if the menu was checked. `student_discount`: text, e.g. "10% with ID".

## metro_edges.csv, metro_fare_slabs.csv — Shreyash, due Dec 27
From the official Pune Metro website/app only.
| column | meaning |
| --- | --- |
| from_station / to_station | adjacent stations on one line |
| line | `purple` / `aqua` |
| minutes | scheduled run time between the two |
| km | distance between them |
| up_to_km, fare_inr | fare chart: fare for trips up to that distance |
`metro_stations.csv`: one row per station with `lat`, `lng` (from the station's Google Maps pin).
Also note first/last train times per line in `docs/` (needed for late return).

## fare_defaults.json — placeholder rates
Used only until `fare_quotes.csv` has 5+ daytime quotes per vehicle; then the API fits real rates automatically.
The app labels every estimate built on placeholders.

## pmpml_buses.csv — Shreyash, due Dec 27
Only places a bus actually reaches. `bus_routes`: route numbers separated by `;`.

## ocr_test_set.csv — Shubham, due Jan 10 (30 UPI screenshots + 15 bills)
Ground truth for the OCR evaluation. Put the images in `data/ocr/` (blurred, never committed unblurred).
`kind`: `upi` or `bill`. `true_items_json`: write `;` where JSON has a comma, so the CSV stays one column:
`[["Paneer tikka"; 220]; ["Naan"; 40]]`. `blurred`: must be `yes` before the file is shared.
Run `node web/scripts/eval-ocr.ts`, then `cd api && python -m pocket.evaluate` puts the numbers in docs/RESULTS.md.

## planner_scenarios.json, sus_responses.csv — team, after the usability test
Shapes are in the files. SUS answers are 1–5 per question, in the standard order.

## Problem survey — Shrutika, due Dec 27 (50+ responses)
Google Form; export responses to `survey_responses.csv`. Include "best and worst time to visit"
questions for each place (seeds crowd data).

## Real trips — everyone, from week 4
Logged by the app itself (`trips` table); nothing to fill in by hand.
