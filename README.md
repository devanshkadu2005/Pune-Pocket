# Pune Pocket

A phone-friendly web app for hostel students to plan a group outing in Pune, get back before curfew and split the bill.

[Live site](https://pune-pocket-web.onrender.com) (you need an account to sign in)

https://github.com/user-attachments/assets/9de8bafc-e73d-4ede-81da-f106351e6912

<p>
  <img src="docs/plan.png" width="300" alt="Evening plan with two stops, rides between them and the latest time to leave">
  <img src="docs/tonight.png" width="300" alt="Tonight screen showing leave by 20:34, curfew 21:30 and the chance of being late">
</p>

The video and screenshots use made-up people. The web app and the planning service are the real code, running locally without any keys. The database is replaced by a small stand-in, the two friends are scripted, and the clock is moved to the evening part-way through.

## What it does

- **Plan together.** One person starts an outing and shares a link. Everyone enters a budget, food choice and mood. Budgets stay private: the group sees only a range, and only after three people have answered.
- **Choose a place.** A map shows which places can be reached and left before curfew. The group ranks a shortlist, and the ranking points pick the winner.
- **Plan the evening.** The app picks stops around the winner, the rides between them and the latest time to leave. You can change the start time, curfew or weather and see a new plan.
- **Get back on time.** During the outing it shows a countdown and the chance of being late. It also has leave-time alerts, optional location sharing, an SOS button and a list of who is back.
- **Split the bill.** Split equally, by shares, by percent, by exact amounts or by bill item. The app then works out who pays whom. Bill photos and UPI screenshots are read on the phone.

### Not finished yet

- The team's data has not been collected, so the CSV files in `data/` have headings only. Fares use placeholder rates, and travel times are estimated from distance. The app labels these as estimates.
- The 25 places have approximate coordinates and are marked unverified. They have no opening hours or prices yet. The one hostel is a placeholder.
- Fare accuracy, trip-time accuracy and bill scanning have not been measured on real data. [docs/RESULTS.md](docs/RESULTS.md) lists what is still missing.
- Alerts have not been tested on a real phone.
- The Hindi and Marathi text is a first draft and covers only part of the app.

## How it works

```mermaid
flowchart LR
  Phone["Web app on the phone"]
  DB["Supabase: login, database, live updates"]
  API["Python planning service"]
  Weather["Open-Meteo: forecast"]
  Roads["OpenRouteService: road times (optional)"]

  Phone <--> DB
  Phone --> API
  API <--> DB
  API --> Weather
  API --> Roads
  DB -- "every minute: any alerts due?" --> API
  API -- "push alert" --> Phone
```

1. The web app saves the outing, budgets and votes in the database. Access rules in the database stop one student reading another's budget.
2. When someone joins or votes, the other phones in the outing update by themselves.
3. For the map and the plan, the web app sends the places, budget, start time and curfew to the planning service.
4. The planning service tries combinations of up to four stops. It keeps those that fit the budget, the opening hours and the curfew, then returns the best one with the latest time to leave.
5. During the outing the database asks the planning service every minute to send any alerts that are due. Expenses go into the database, and the app turns the balances into payments.

More detail: [docs/architecture.md](docs/architecture.md).

## Tech stack

| Tool | Why |
| --- | --- |
| React, TypeScript, Vite | One web app that works on Android, iPhone and laptops |
| Tailwind CSS, shadcn/ui | Styling and basic components |
| Leaflet, OpenStreetMap | The curfew map |
| Tesseract.js | Reads bill photos on the phone |
| Python, FastAPI | Planning, fares, late risk and suggestions |
| Supabase (Postgres, PostGIS) | Login, database, access rules and live updates |
| Open-Meteo, OpenRouteService | Rain forecast and road travel times |
| GitHub Actions | Tests on every push and a weekly refit from logged trips |

## Run it locally

You need Python 3.13 or newer, Node 24 and Docker Desktop. Run each step from the repository folder, in Git Bash on Windows.

1. **Planning service.** It works without any keys.

   ```sh
   cd api
   pip install -r requirements.txt
   python -m pytest
   python -m uvicorn main:app --port 8000
   ```

2. **Database.** In a second terminal. This starts Supabase in Docker, creates the tables and loads the 25 places. It needs several GB of free memory.

   ```sh
   npx supabase start
   npx supabase status
   ```

3. **Web app.** In a third terminal. Paste the anon key from `npx supabase status` into `web/.env.local`.

   ```sh
   cd web
   npm ci
   cp .env.example .env.local
   npm run dev
   ```

4. Open http://localhost:5173 and sign up. Sign-up emails are not really sent; read them at http://127.0.0.1:54324.
5. Run `npx supabase stop` when you are done.

Without step 2 the web app opens at the login page, but you can't sign in. Alerts, test friends, evaluation and deployment are covered in [docs/commands.md](docs/commands.md).

## Who built what

| Folder | What | Owner |
| --- | --- | --- |
| `web/` | React + Vite + TypeScript + Tailwind + shadcn/ui | Shubham, Shrutika |
| `api/` | Python FastAPI logic service: planner, fares, risk, settle-up | Shreyash, Shruti |
| `supabase/` | Database tables, row-level security, seed data, RLS tests | Shreyash |
| `data/` | Collected datasets + data dictionary | everyone |
| `docs/` | Architecture, timeline, guide note, free-tier checklist | |

Devansh Kadu built the working app and hosts it on Render.

AI wrote much of this code; every change is reviewed and tested by the team.

## Credits and data sources

- Map data: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- Weather: [Open-Meteo](https://open-meteo.com/).
- Road travel times: [OpenRouteService](https://openrouteservice.org/) by HeiGIT, used only when a key is set.
- Fonts: Schibsted Grotesk, Instrument Sans and DM Mono.
- Place names and approximate coordinates were entered by hand and still need checking. The plan for collecting real data is in [data/README.md](data/README.md).
