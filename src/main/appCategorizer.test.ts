import { describe, expect, it } from 'vitest';
import { categorizeActiveApp, resolveEffectiveProcessingMode } from './appCategorizer';

describe('categorizeActiveApp', () => {
  it('detects code editors and terminals', () => {
    expect(categorizeActiveApp('Code.exe', 'index.ts - Visual Studio Code')).toBe('code');
    expect(categorizeActiveApp('WindowsTerminal', 'PowerShell')).toBe('code');
  });

  it('detects email and chat apps including browser webmail', () => {
    expect(categorizeActiveApp('OUTLOOK.EXE', 'Inbox - Outlook')).toBe('email');
    expect(categorizeActiveApp('chrome', 'Inbox (3) - Gmail - Google Chrome')).toBe('email');
    expect(categorizeActiveApp('Slack.exe', '#engineering - Slack')).toBe('chat');
    expect(categorizeActiveApp('msedge', 'Discord | #general')).toBe('chat');
  });

  it('falls back to browser or other', () => {
    expect(categorizeActiveApp('chrome', 'Wikipedia')).toBe('browser');
    expect(categorizeActiveApp('notepad', 'Untitled - Notepad')).toBe('other');
  });

  it('auto-switches processing mode by active app category', () => {
    expect(resolveEffectiveProcessingMode('clean', 'code', true)).toBe('developer');
    expect(resolveEffectiveProcessingMode('clean', 'email', true)).toBe('email');
    expect(resolveEffectiveProcessingMode('clean', 'chat', true)).toBe('message');
    expect(resolveEffectiveProcessingMode('clean', 'other', true)).toBe('clean');
    expect(resolveEffectiveProcessingMode('custom', 'code', true)).toBe('custom');
    expect(resolveEffectiveProcessingMode('clean', 'code', false)).toBe('clean');
  });
});
