# 3-minute demo (review day)

Before: open the app on two phones 5 minutes early (the free API host sleeps; the first request can take close to a
minute). Have one outing ready in planning with 3 people who have entered budgets. Keep the backup screen recording
of this same script on the laptop in case Wi-Fi fails.

| Time | Phone | Do | Say |
| --- | --- | --- | --- |
| 0:00 | A | Home → New outing, share the WhatsApp link | "Hostel outings break on three things: money, curfew and who decides. This plans around all three." |
| 0:20 | B | Open the link, type "cheap chill evening for 4, veg, back by 9:30", tap Fill, save | "Budgets stay hidden. The group only sees a range, and only once 3 people have entered one." |
| 0:45 | A | Show the group budget range and the curfew map | "Green places can be reached and left before the hostel's curfew, using our measured Pune travel times." |
| 1:05 | A, B | Vote on 3 places; A taps Close voting | "Ranked voting (Borda count), so the place most people are happy with wins." |
| 1:25 | A | Plan the evening; open "what if we leave 30 min later" | "Cheapest mix of autos, bikes and cabs for the group, and the time to leave so everyone's back before curfew." |
| 1:50 | A | Start the outing: countdown + late-risk meter; show the alert schedule | "Alerts are scheduled on the server, so they still arrive if the phone is locked." |
| 2:10 | B | Add expense: scan a bill, tap items, Save | "The bill is read on the phone; nothing is uploaded." |
| 2:30 | A | Money → Settle up: 2 payments clear the group; tap the UPI link | "Fewest payments, checked against brute force on 300 random groups." |
| 2:45 | A | "I'm back": the trip is logged | "Every trip home improves next week's estimates: the model retrains weekly on our own data." |
| 3:00 | | | Stop. Take questions. |

Likely questions (answers in the plan's Viva prep table): budget privacy (row-level security; show `rls_test.sql`),
fare accuracy (docs/RESULTS.md), no internet (open the app offline: plans and balances still show), location ethics
(off by default, outing-only, deleted after "I'm back").
