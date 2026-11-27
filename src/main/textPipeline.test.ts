import { describe, expect, it } from 'vitest';
import { applyLocalCleanup } from './textPipeline';
import { DEFAULT_SETTINGS } from './store';

describe('applyLocalCleanup', () => {
  it('strips filler words and applies smart capitalization & punctuation', () => {
    const out = applyLocalCleanup(
      'um hello everyone uh this is a test of saywise',
      DEFAULT_SETTINGS.styles,
      [{ id: '1', word: 'Saywise', createdAt: '' }],
      []
    );
    expect(out).toBe('Hello everyone this is a test of Saywise.');
  });

  it('expands voice snippets and dictionary replacements', () => {
    const out = applyLocalCleanup(
      'please send it to my email and check typescript',
      DEFAULT_SETTINGS.styles,
      [{ id: '1', word: 'typescript', replacement: 'TypeScript', createdAt: '' }],
      [{ id: 's1', trigger: 'my email', expansion: 'alex@example.com', createdAt: '' }]
    );
    expect(out).toBe('Please send it to alex@example.com and check TypeScript.');
  });

  it('handles spoken self-corrections like scratch that', () => {
    const out = applyLocalCleanup(
      'lets meet at 3pm scratch that lets meet at 4pm tomorrow',
      DEFAULT_SETTINGS.styles,
      [],
      []
    );
    expect(out).toBe('Lets meet at 4pm tomorrow.');
  });
});
