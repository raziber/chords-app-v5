import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { createStack, currentEntry, entryFromState, moveToEntry, needsHomeSeed, nowPlayingVisible, planHomeNavigation, planTabNavigation, replaceEntry, replacesReaderEntry, pushEntry, readerEntryDelta, type StackEntry } from './navigation';
import { NowPlaying } from './NowPlaying';

const emberCss: string = readFileSync(new URL('./ember.css', import.meta.url), 'utf8');
const mainSource: string = readFileSync(new URL('./main.tsx', import.meta.url), 'utf8');
const entry = (id: number, view: StackEntry['view'], extra: Partial<StackEntry> = {}): StackEntry => ({ id, view, ...extra });
const stackOf = (entries: StackEntry[], index = entries.length - 1) => ({ ...createStack(entries), index });

describe('tab navigation plan', () => {
  it('ignores a tap on the active tab root', () => {
    expect(planTabNavigation(stackOf([entry(1, 'home')]), 'home')).toEqual({ kind: 'stay' });
  });

  it('pops to a tab root below instead of pushing a duplicate', () => {
    const stack = stackOf([entry(1, 'home'), entry(2, 'library')]);
    expect(planTabNavigation(stack, 'home')).toEqual({ kind: 'pop', delta: -1 });
  });

  it('pushes a tab that is not in the stack', () => {
    expect(planTabNavigation(stackOf([entry(1, 'home')]), 'library')).toEqual({ kind: 'push' });
  });

  it('does not loop Home -> Library -> Home: the second Home pops and the stack is not extended', () => {
    let stack = stackOf([entry(1, 'home')]);
    stack = pushEntry(stack, entry(2, 'library'));
    const plan = planTabNavigation(stack, 'home');
    expect(plan).toEqual({ kind: 'pop', delta: -1 });
    expect(stack.entries).toHaveLength(2);
  });

  it('pushes a tuner entry over a reader so Back returns to the song', () => {
    const stack = stackOf([entry(1, 'home'), entry(2, 'reader', { songId: 's' })]);
    expect(planTabNavigation(stack, 'tuner')).toEqual({ kind: 'push' });
  });

  it('leaves a playlist detail by popping to the library root below, or pushing a root when none exists', () => {
    expect(planTabNavigation(stackOf([entry(1, 'library'), entry(2, 'library', { detail: true })]), 'library')).toEqual({ kind: 'pop', delta: -1 });
    expect(planTabNavigation(stackOf([entry(1, 'home'), entry(2, 'library', { detail: true })]), 'library')).toEqual({ kind: 'push' });
  });

  it('never treats an overlay entry as a tab root', () => {
    expect(planTabNavigation(stackOf([entry(1, 'home'), entry(2, 'home', { overlay: 'queue' })]), 'home')).toEqual({ kind: 'pop', delta: -1 });
  });

  it('does not treat an editor over Create as the Create root', () => {
    expect(planTabNavigation(stackOf([entry(1, 'home'), entry(2, 'create', { detail: true })]), 'create')).toEqual({ kind: 'push' });
  });
});

describe('history stack mirror', () => {
  it('drops forward entries on push and finds entries on popstate', () => {
    let stack = stackOf([entry(1, 'home'), entry(2, 'library'), entry(3, 'tuner')]);
    stack = moveToEntry(stack, 1)!;
    expect(currentEntry(stack)?.id).toBe(1);
    expect(moveToEntry(stack, 3)?.index).toBe(2);
    stack = pushEntry(stack, entry(4, 'settings'));
    expect(stack.entries.map(item => item.id)).toEqual([1, 4]);
  });

  it('returns undefined for entries from another page load', () => {
    expect(moveToEntry(stackOf([entry(1, 'home')]), 99)).toBeUndefined();
  });

  it('derives entries from history states, excluding drafts from song identity', () => {
    expect(entryFromState({ view: 'reader', song: { id: 'a' } }, 5)).toEqual({ id: 5, view: 'reader', songId: 'a' });
    expect(entryFromState({ view: 'reader', song: { id: 'a' }, draftMode: 'preview' }, 6).songId).toBeUndefined();
    expect(entryFromState({ view: 'library', playlistId: 'p' }, 7).detail).toBe(true);
    expect(entryFromState({ view: 'home', overlay: 'queue' }, 8).overlay).toBe('queue');
  });
});

describe('deep-link seeding', () => {
  it('seeds home under non-home deep links but not reloads or home', () => {
    expect(needsHomeSeed('tuner', false)).toBe(true);
    expect(needsHomeSeed('library', false)).toBe(true);
    expect(needsHomeSeed('tuner', true)).toBe(false);
    expect(needsHomeSeed('home', false)).toBe(false);
  });
});

describe('now-playing bar', () => {
  it('finds the reader entry below for the same song only', () => {
    const stack = stackOf([entry(1, 'home'), entry(2, 'reader', { songId: 'a' }), entry(3, 'tuner')]);
    expect(readerEntryDelta(stack, 'a')).toBe(-1);
    expect(readerEntryDelta(stack, 'b')).toBeUndefined();
    expect(readerEntryDelta(stackOf([entry(1, 'reader', { songId: 'a' })]), 'a')).toBeUndefined();
  });

  it('is hidden in the reader and without a song', () => {
    expect(nowPlayingVisible('reader', true)).toBe(false);
    expect(nowPlayingVisible('home', false)).toBe(false);
    for (const view of ['home', 'library', 'tuner', 'settings', 'artist', 'create'] as const) expect(nowPlayingVisible(view, true)).toBe(true);
  });

  it('renders a labelled return button with title and artist and no playback claim', () => {
    const markup = renderToStaticMarkup(<NowPlaying song={{ id: 'a', title: 'שיר', artist: 'Artist' }} onOpen={() => undefined} />);
    expect(markup).toContain('aria-label="Return to שיר"');
    expect(markup).toContain('dir="auto"');
    expect(markup).toContain('Artist');
    expect(markup).not.toMatch(/pause|play"/i);
  });

  it('reserves space and never scrolls horizontally', () => {
    expect(emberCss).toMatch(/main\.has-now-playing \{\s*padding-bottom/);
    expect(emberCss).toMatch(/\.now-playing-text strong,\s*\.now-playing-text small \{[^}]*text-overflow: ellipsis/);
  });
});

describe('main wiring', () => {
  it('keeps the remembered song when switching tabs and routes the queue through history', () => {
    expect(mainSource).toContain('planTabNavigation(navStack.current, next)');
    expect(mainSource).toContain("overlay: 'queue'");
    expect(mainSource).toContain('onClick={openQueue}');
    expect(mainSource).toContain('closeQueue(() => openQueueIndex(index))');
  });
});

describe('reader chain collapse and home', () => {
  it('replaces only a plain reader entry; drafts, overlays and non-reader push', () => {
    expect(replacesReaderEntry(entry(2, 'reader', { songId: 'a' }), false)).toBe(true);
    expect(replacesReaderEntry(entry(2, 'reader'), true)).toBe(false);
    expect(replacesReaderEntry(entry(2, 'reader', { overlay: 'queue' }), false)).toBe(false);
    expect(replacesReaderEntry(entry(1, 'home'), false)).toBe(false);
    expect(replacesReaderEntry(undefined, false)).toBe(false);
  });

  it('keeps the origin one step below after repeated song replacement', () => {
    let stack = pushEntry(stackOf([entry(1, 'home')]), entry(2, 'reader', { songId: 'a' }));
    stack = replaceEntry(stack, entry(2, 'reader', { songId: 'b' }));
    stack = replaceEntry(stack, entry(2, 'reader', { songId: 'c' }));
    expect(stack.entries.map(item => item.id)).toEqual([1, 2]);
    expect(currentEntry(stack)?.songId).toBe('c');
  });

  it('home pops the whole chain to a home root below', () => {
    const stack = stackOf([entry(1, 'home'), entry(2, 'library'), entry(3, 'reader', { songId: 'a' })]);
    expect(planHomeNavigation(stack)).toEqual({ kind: 'pop', delta: -2 });
  });

  it('home replaces the entry when no home root is below', () => {
    expect(planHomeNavigation(stackOf([entry(1, 'library'), entry(2, 'reader', { songId: 'a' })]))).toEqual({ kind: 'replace' });
    expect(planHomeNavigation(stackOf([entry(1, 'home')]))).toEqual({ kind: 'stay' });
  });
});
