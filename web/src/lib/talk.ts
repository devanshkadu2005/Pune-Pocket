// F5 talk-to-plan: "cheap chill evening for 4, back by 9:30" → form fields the user then confirms.
// Runs on the phone with no AI service, so nothing personal leaves the device (the plan's Gemini option is not needed for this).
export type Talk = { budget?: number; mood?: 'food' | 'shopping' | 'chill' | 'sightseeing'; food?: 'veg' | 'jain' | 'any'; people?: number; backBy?: string }

const WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 }
const MOODS: [RegExp, Talk['mood']][] = [
  [/\b(chill|relax|cafe|café|hang ?out|lake|garden)/, 'chill'], [/\b(shop|shopping|mall|market|street shopping)/, 'shopping'],
  [/\b(sightsee|sightseeing|fort|temple|museum|explore|heritage)/, 'sightseeing'], [/\b(food|eat|dinner|lunch|snack|street food|biryani|misal)/, 'food'],
]

export function parseTalk(text: string): Talk {
  const s = text.toLowerCase()
  const out: Talk = {}
  const rupees = /(?:₹|rs\.?|inr)\s*(\d{2,5})|(\d{2,5})\s*(?:rs|rupees|₹|bucks)/.exec(s)
  if (rupees) out.budget = Number(rupees[1] ?? rupees[2])
  else if (/\b(cheap|budget|broke|low[- ]cost|kam)\b/.test(s)) out.budget = 300
  else if (/\b(fancy|treat|splurge|party)\b/.test(s)) out.budget = 1000
  for (const [re, m] of MOODS) if (re.test(s)) { out.mood = m; break }
  if (/\bjain\b/.test(s)) out.food = 'jain'
  else if (/\b(veg|vegetarian|pure veg)\b/.test(s) && !/non[- ]?veg/.test(s)) out.food = 'veg'
  else if (/non[- ]?veg|chicken|mutton|egg/.test(s)) out.food = 'any'
  const n = /\b(?:for|of|we are|we're)\s+(\d{1,2}|two|three|four|five|six|seven|eight)\b|\b(\d{1,2}|two|three|four|five|six|seven|eight)\s+(?:of us|people|friends|log)\b/.exec(s)
  if (n) out.people = Number(WORDS[n[1] ?? n[2]] ?? n[1] ?? n[2])
  const t = /\b(?:back|home|return|curfew)\s*(?:by|before|at)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?/.exec(s)
  if (t) {
    let h = Number(t[1])
    if (t[3] === 'pm' && h < 12) h += 12
    else if (t[3] === 'am' && h === 12) h = 0
    else if (!t[3] && h >= 5 && h < 12) h += 12   // "back by 9:30" means the evening
    out.backBy = `${String(h % 24).padStart(2, '0')}:${t[2] ?? '00'}`
  }
  return out
}
