/**
 * Multilingual profanity, offensive, and unparliamentary word filter
 * covering all 10 supported languages (en, hi, ta, ar, bn, zh, te, fr, ru, es).
 */

const LATIN_BLOCKLIST = [
  // English
  'fuck', 'fucking', 'fucked', 'fucker', 'motherfucker',
  'shit', 'bullshit', 'shitty',
  'bitch', 'bitches', 'bastard', 'asshole', 'dickhead', 'cocksucker',
  'cunt', 'whore', 'slut', 'dumbass', 'jackass', 'dipshit',
  // Hindi / Urdu romanized
  'chutiya', 'bhosdike', 'madarchod', 'behenchod', 'bhenchod', 'harami', 'kamina', 'gandu', 'randi', 'lauda', 'lund',
  // Tamil romanized
  'thevdiya', 'oombu', 'punda', 'otha', 'koothi', 'baadu', 'mayiru',
  // Bengali romanized
  'bokachoda', 'choda', 'magi', 'khanki',
  // Telugu romanized
  'lanja', 'pooka', 'modda', 'gudda',
  // French
  'merde', 'putain', 'salope', 'connard', 'connasse', 'encule', 'enculé', 'batard', 'bâtard', 'fdp',
  // Spanish
  'mierda', 'puta', 'puto', 'cabron', 'cabrón', 'pendejo', 'gilipollas', 'coño', 'joder', 'maricon', 'maricón',
  // Russian romanized
  'blyat', 'suka', 'pizda', 'khuy',
];

const UNICODE_BLOCKLIST = [
  // Hindi (Devanagari)
  'चूतिया', 'मादरचोद', 'बहनचोद', 'भोसड़ीके', 'हरामी', 'कमीना', 'गांडू', 'रंडी', 'लौड़ा', 'लंड',
  // Tamil
  'தேவடியா', 'புண்டை', 'ஓத்தா', 'கூதி', 'மயிரு', 'பாடு',
  // Arabic
  'كس', 'شرموطة', 'قحبة', 'عرص', 'منيوك', 'خرا', 'ابن الكلب', 'زبي',
  // Bengali
  'বোকাচোদা', 'চোদা', 'খানকি', 'মাগি', 'হারামি',
  // Chinese (Simplified)
  '操你妈', '草泥马', '傻逼', '妈逼', '王八蛋', '狗娘养的', '去死', '混蛋',
  // Telugu
  'లంజ', 'పూకు', 'మొడ్డ', 'గుద్ద', 'దెంగు',
  // Russian (Cyrillic)
  'блядь', 'блять', 'сука', 'пизда', 'хуй', 'ебать', 'мудак', 'пидор',
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const LATIN_REGEX = new RegExp(
  `\\b(?:${LATIN_BLOCKLIST.map(escapeRegex).join('|')})\\b`,
  'gi'
);

const UNICODE_REGEX = new RegExp(
  `(?:${UNICODE_BLOCKLIST.map(escapeRegex).join('|')})`,
  'g'
);

/**
 * Replaces offensive, abusive, or unparliamentary words with '***' across all supported languages.
 */
export function filterOffensiveWords(text: string): string {
  if (!text) return text;
  return text.replace(LATIN_REGEX, '***').replace(UNICODE_REGEX, '***');
}
