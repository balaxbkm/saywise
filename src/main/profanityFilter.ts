/**
 * English profanity and offensive word filter.
 */

const LATIN_BLOCKLIST = [
  'fuck', 'fucking', 'fucked', 'fucker', 'motherfucker',
  'shit', 'bullshit', 'shitty',
  'bitch', 'bitches', 'bastard', 'asshole', 'dickhead', 'cocksucker',
  'cunt', 'whore', 'slut', 'dumbass', 'jackass', 'dipshit',
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const LATIN_REGEX = new RegExp(
  `\\b(?:${LATIN_BLOCKLIST.map(escapeRegex).join('|')})\\b`,
  'gi'
);

/**
 * Replaces offensive words with '***'.
 */
export function filterOffensiveWords(text: string): string {
  if (!text) return text;
  return text.replace(LATIN_REGEX, '***');
}
