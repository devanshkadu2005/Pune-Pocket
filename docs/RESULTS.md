# Results

Generated 12 Dec 2026 03:08 by `python -m pocket.evaluate`. Rows without data say what is missing; no number here is estimated or invented.

| What | Result |
| --- | --- |
| Fare accuracy (fit on 80% of quotes, test on 20%) | Not measured yet: needs at least 7 daytime quotes per vehicle in data/fare_quotes.csv |
| Return-time accuracy | Not measured yet: needs logged trips (tap “We're leaving now” and “I'm back” on real outings) |
| Late-risk meter | Not measured yet: needs logged trips |
| Planner quality | Not measured yet: add the team's 10 paper plans to data/planner_scenarios.json |
| UPI scan | Not measured yet: add screenshots to data/ocr/ and rows to data/ocr_test_set.csv, then run `node web/scripts/eval-ocr.ts` |
| Bill scan | Not measured yet: same as UPI scan, with `kind` = bill |
| Settle-up (vs brute-force minimum, 300 random groups of 3–8 each) | any amounts: optimal in 100%, 0 extra payments on average; round ₹50 amounts: optimal in 93%, 0.07 extra on average, at most 1 |
| Usability (SUS, 68 = average) | Not measured yet: fill data/sus_responses.csv after the usability test |
| Problem survey | Run the Google Form (50+ students) and paste the charts into the report |
| Field test | Record 3–5 real outings in docs/field-test.md: what broke, what helped, quotes |
