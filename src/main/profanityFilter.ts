/**
 * Multilingual profanity, offensive, and unparliamentary word filter
 * covering English, Hindi, and Tamil (en, hi, ta).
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
];

const UNICODE_BLOCKLIST = [
  // Hindi (Devanagari)
  'चूतिया', 'मादरचोद', 'बहनचोद', 'भोसड़ीके', 'हरामी', 'कमीना', 'गांडू', 'रंडी', 'लौड़ा', 'लंड',
  // Tamil
  'தேவடியா', 'புண்டை', 'ஓத்தா', 'கூதி', 'மயிரு', 'பாடு',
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
