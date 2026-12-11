# Free-tier checklist: verify in week 1

The build plan's limits came from memory. I have **not** checked any of them either, so no numbers are written here on purpose.
Open each pricing page, fill in the last two columns, and date it. Re-check the week before the review.

| Service | Check on its pricing / docs page | What we depend on | Limit found | Checked on |
| --- | --- | --- | --- | --- |
| Supabase | supabase.com/pricing | DB size, monthly active users, Realtime connections, Storage size, **pause after inactivity**, pg_cron availability | | |
| Render | render.com/pricing | Free web service hours, **sleep after idle + cold-start time** | | |
| OpenRouteService | openrouteservice.org/plans | Daily/minute limits for directions, **isochrones**, matrix | | |
| Open-Meteo | open-meteo.com/en/pricing | Non-commercial daily calls (no key) | | |
| Gemini API | ai.google.dev/pricing | Free-tier requests per minute/day; **whether free-tier inputs are used for training** | | |
| GitHub Actions | docs.github.com → billing for Actions | Free minutes (unlimited for public repos?) | | |
| OpenStreetMap tiles | operations.osmfoundation.org/policies/tiles | Tile usage policy (needs attribution, no heavy use) | | |

After filling in: put the real numbers into the "Risks and free-tier limits" table of the report.
