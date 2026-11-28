import { AppCategory, ProcessingMode } from '../shared/types';

const CODE_PROCESSES = new Set([
  'code',
  'cursor',
  'windsurf',
  'devenv',
  'idea64',
  'pycharm64',
  'webstorm64',
  'sublime_text',
  'notepad++',
  'windowsterminal',
  'powershell',
  'pwsh',
  'cmd',
  'alacritty',
  'wezterm-gui',
  'antigravity',
]);

const EMAIL_PROCESSES = new Set(['outlook', 'olk', 'thunderbird', 'mailspring']);

const CHAT_PROCESSES = new Set([
  'slack',
  'discord',
  'teams',
  'ms-teams',
  'whatsapp',
  'telegram',
  'signal',
  'zoom',
]);

const BROWSER_PROCESSES = new Set([
  'chrome',
  'msedge',
  'firefox',
  'brave',
  'arc',
  'opera',
  'vivaldi',
]);

export function categorizeActiveApp(processName: string, windowTitle: string): AppCategory {
  const proc = processName.toLowerCase().replace(/\.exe$/, '');
  const title = windowTitle.toLowerCase();

  if (CODE_PROCESSES.has(proc)) return 'code';
  if (EMAIL_PROCESSES.has(proc)) return 'email';
  if (CHAT_PROCESSES.has(proc)) return 'chat';

  if (BROWSER_PROCESSES.has(proc)) {
    if (
      title.includes('gmail') ||
      title.includes('outlook') ||
      title.includes('proton mail') ||
      title.includes('fastmail')
    ) {
      return 'email';
    }
    if (
      title.includes('slack') ||
      title.includes('discord') ||
      title.includes('whatsapp') ||
      title.includes('messenger') ||
      title.includes('teams')
    ) {
      return 'chat';
    }
    if (
      title.includes('github') ||
      title.includes('gitlab') ||
      title.includes('stack overflow')
    ) {
      return 'code';
    }
    return 'browser';
  }

  return 'other';
}

/**
 * Automatically selects the best processing mode for the active application category
 * unless the user is using Custom mode or disabled auto-switching.
 */
export function resolveEffectiveProcessingMode(
  configuredMode: ProcessingMode,
  category: AppCategory,
  autoSwitch: boolean
): ProcessingMode {
  if (!autoSwitch || configuredMode === 'custom') {
    return configuredMode;
  }
  if (category === 'code') return 'developer';
  if (category === 'email') return 'email';
  if (category === 'chat') return 'message';
  return configuredMode;
}
