# Report and deck changes (from the build plan) — tick when done

- [ ] Add objective: "Support group decisions and safe return during the outing."
- [ ] Methodology: replace with docs/architecture.md diagram + stack table; state the move from SQLite/plain HTML as a design decision with reasons.
- [ ] Literature review: drop the unrelated papers (Turtle visualisation, GenAI code optimisation, Django/Node comparisons).
- [ ] Add papers: group decision-making, orienteering/itinerary planning, travel-time prediction, receipt OCR, location privacy. Verify each on IEEE Xplore.
- [ ] Novelty: curfew-aware planning, hidden group budgets, curfew map, model trained on data collected in Pune.
- [ ] Results: paste docs/RESULTS.md tables (re-run `python -m pocket.evaluate` after data collection) with charts. Report the real numbers, whatever they are.
- [ ] Note what changed from the plan: talk-to-plan runs on the phone (no Gemini), so no personal text leaves the device.
- [ ] AI use: "AI helped write code; every output was reviewed and tested by the team."
- [ ] Future scope: learn the rain penalty from monsoon data, more cities, a warden dashboard.
- [ ] Hindi/Marathi text checked by a native speaker (web/src/lib/i18n.ts).
- [ ] Field test log filled (docs/field-test.md), survey charts added.
