// F33 English, Hindi, Marathi. Strings without a translation stay in English.
// The Hindi and Marathi below are a first draft: have a native speaker check them before release.
import { useSyncExternalStore } from 'react'

export type Lang = 'en' | 'hi' | 'mr'
export const LANGS: [Lang, string][] = [['en', 'English'], ['hi', 'हिन्दी'], ['mr', 'मराठी']]

const T: Record<string, [string, string]> = {
  // [Hindi, Marathi]
  'Discover': ['खोजें', 'शोधा'],
  'Outings': ['आउटिंग', 'सहली'],
  'Money': ['पैसे', 'पैसे'],
  'Settings': ['सेटिंग्स', 'सेटिंग्ज'],
  'Sign out': ['साइन आउट', 'साइन आउट'],
  'Admin': ['एडमिन', 'अ‍ॅडमिन'],
  'Your outings': ['आपकी आउटिंग', 'तुमच्या सहली'],
  'Plan an outing': ['आउटिंग प्लान करें', 'सहलीचे नियोजन करा'],
  'Create and share': ['बनाएं और शेयर करें', 'तयार करा आणि शेअर करा'],
  "Who's coming": ['कौन आ रहा है', 'कोण येत आहे'],
  'Your preferences': ['आपकी पसंद', 'तुमची आवड'],
  'Describe the evening': ['शाम के बारे में लिखें', 'संध्याकाळ कशी हवी ते लिहा'],
  'Fill the form': ['फ़ॉर्म भरें', 'फॉर्म भरा'],
  'Save': ['सेव करें', 'जतन करा'],
  'Leave in': ['निकलने में', 'निघायला'],
  'Leave now': ['अभी निकलें', 'आता निघा'],
  "We're leaving now": ['हम अभी निकल रहे हैं', 'आम्ही आता निघत आहोत'],
  'Running late': ['देर हो रही है', 'उशीर होत आहे'],
  'SOS': ['SOS', 'SOS'],
  'Call 112': ['112 पर कॉल करें', '112 वर कॉल करा'],
  'Open location': ['लोकेशन खोलें', 'लोकेशन उघडा'],
  "I'm safe": ['मैं सुरक्षित हूँ', 'मी सुरक्षित आहे'],
  'Buddy check': ['साथी जाँच', 'सोबती तपासणी'],
  "Who's back": ['कौन लौटा', 'कोण परतले'],
  "I'm back at the hostel": ['मैं हॉस्टल लौट आया/आई', 'मी हॉस्टेलवर परतलो/परतले'],
  'End the outing for everyone': ['सबके लिए आउटिंग खत्म करें', 'सर्वांसाठी सहल संपवा'],
  'How busy is it here?': ['यहाँ कितनी भीड़ है?', 'इथे किती गर्दी आहे?'],
  'Add an expense': ['खर्च जोड़ें', 'खर्च जोडा'],
  'Add expense': ['खर्च जोड़ें', 'खर्च जोडा'],
  'Balances': ['हिसाब', 'हिशोब'],
  'Settle up': ['हिसाब चुकाएँ', 'हिशोब मिटवा'],
  "I've paid": ['मैंने पैसे दे दिए', 'मी पैसे दिले'],
  'Confirm': ['पुष्टि करें', 'खात्री करा'],
  'Your spending': ['आपका खर्च', 'तुमचा खर्च'],
  'Picked for you': ['आपके लिए चुने गए', 'तुमच्यासाठी निवडलेले'],
  'Open now': ['अभी खुला', 'आता उघडे'],
  "This week's events": ['इस हफ़्ते के कार्यक्रम', 'या आठवड्याचे कार्यक्रम'],
  'Rate it': ['रेटिंग दें', 'रेटिंग द्या'],
  'Language': ['भाषा', 'भाषा'],
  'Emergency contacts': ['आपातकालीन संपर्क', 'आपत्कालीन संपर्क'],
  'Your data': ['आपका डेटा', 'तुमचा डेटा'],
  "You're offline. Changes will sync when you're back online.": ['आप ऑफ़लाइन हैं। ऑनलाइन होते ही बदलाव सिंक होंगे।', 'तुम्ही ऑफलाइन आहात. ऑनलाइन आल्यावर बदल सिंक होतील.'],
}

export function translate(lang: Lang, s: string): string {
  if (lang === 'en') return s
  return T[s]?.[lang === 'hi' ? 0 : 1] ?? s
}

const KEY = 'pp-lang'
const subs = new Set<() => void>()
const current = (): Lang => (['en', 'hi', 'mr'].includes(localStorage.getItem(KEY) ?? '') ? (localStorage.getItem(KEY) as Lang) : 'en')

export function setLang(l: Lang) {
  localStorage.setItem(KEY, l)
  document.documentElement.lang = l
  subs.forEach((f) => f())
}

/** const t = useT(); t('Discover') — re-renders when the language changes. */
export function useT() {
  const lang = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, current, () => 'en' as Lang)
  return Object.assign((s: string) => translate(lang, s), { lang })
}
