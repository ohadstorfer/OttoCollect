import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The send-chat-digest edge function can't import from src/, so it ships a copy
// of chatDigest.ts. This keeps the two from drifting apart.
describe('chatDigest edge-function copy', () => {
  it('matches src/lib/chatDigest.ts (below its 4-line header)', () => {
    const source = readFileSync(resolve(__dirname, 'chatDigest.ts'), 'utf8');
    const copy = readFileSync(
      resolve(__dirname, '../../supabase/functions/_shared/chatDigest.ts'),
      'utf8'
    );
    expect(copy.split('\n').slice(4).join('\n')).toBe(source);
  });
});
