// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const appSource = readFileSync(new URL('../main.tsx', import.meta.url), 'utf8');
const editorSource = readFileSync(new URL('./CreateSongScreen.tsx', import.meta.url), 'utf8');
const librarySource = readFileSync(new URL('../LibraryScreen.tsx', import.meta.url), 'utf8');

describe('leaving the song editor', () => {
  it('does not block app tabs, now-playing or browser navigation on a dirty create or edit view', () => {
    expect(appSource).not.toContain('Leave song editor?');
    expect(appSource).not.toContain('canLeaveCurrentView');
    expect(appSource).not.toContain('createDirtyRef');
    expect(appSource).toContain("window.addEventListener('popstate', pop)");
    expect(editorSource).not.toContain('beforeunload');
  });

  it('preserves local autosave and unrelated destructive confirmations', () => {
    expect(editorSource).toContain('saveCreateSongDraft(draft)');
    expect(editorSource).toContain('if (personalMode) return;');
    expect(editorSource).toContain('if (editOwnSongMode) return;');
    expect(editorSource).toContain("window.confirm('Clear this draft?')");
    expect(editorSource).toContain("window.confirm('Replace the current song body with the format example?')");
    expect(librarySource).toContain('window.confirm(');
  });
});
