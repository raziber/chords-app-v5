// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNoticeController, NOTICE_AUTO_DISMISS_MS } from './notice';

const personalToolsSource: string = readFileSync(
  new URL('./song-page/PersonalVersionTools.tsx', import.meta.url),
  'utf8',
);
const mainSource: string = readFileSync(new URL('./main.tsx', import.meta.url), 'utf8');

afterEach(() => {
  vi.useRealTimers();
});

describe('transient notice auto-dismiss and reset controller', () => {
  it('auto-dismisses a notice after NOTICE_AUTO_DISMISS_MS', () => {
    vi.useFakeTimers();
    const history: Array<string | undefined> = [];
    const controller = createNoticeController((value) => history.push(value));

    controller.show('Personal version removed.');
    expect(controller.get()).toBe('Personal version removed.');
    expect(history).toEqual(['Personal version removed.']);

    vi.advanceTimersByTime(NOTICE_AUTO_DISMISS_MS - 1);
    expect(controller.get()).toBe('Personal version removed.');

    vi.advanceTimersByTime(1);
    expect(controller.get()).toBeUndefined();
    expect(history).toEqual(['Personal version removed.', undefined]);
  });

  it('resets the auto-dismiss timer when a replacement notice is shown', () => {
    vi.useFakeTimers();
    const history: Array<string | undefined> = [];
    const controller = createNoticeController((value) => history.push(value), 3000);

    controller.show('Personal version removed.');
    vi.advanceTimersByTime(2500);

    controller.show('Correction submitted for review.');
    vi.advanceTimersByTime(2500);
    expect(controller.get()).toBe('Correction submitted for review.');

    vi.advanceTimersByTime(500);
    expect(controller.get()).toBeUndefined();
    expect(history).toEqual([
      'Personal version removed.',
      'Correction submitted for review.',
      undefined,
    ]);
  });

  it('clears immediately on clear() or empty show() and cancels pending timers', () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const controller = createNoticeController(onChange, 4000);

    controller.show('Personal version removed.');
    controller.clear();
    expect(controller.get()).toBeUndefined();
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith(undefined);

    vi.advanceTimersByTime(10_000);
    expect(onChange).toHaveBeenCalledTimes(2);

    controller.show('Personal version saved.');
    controller.show('');
    expect(controller.get()).toBeUndefined();
    vi.advanceTimersByTime(10_000);
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it('cancels pending timers on dispose without firing listener after unmount', () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const controller = createNoticeController(onChange, 4000);

    controller.show('Personal version removed.');
    controller.dispose();
    vi.advanceTimersByTime(10_000);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('wires auto-dismiss and song/navigation clearing in PersonalVersionTools and App', () => {
    expect(personalToolsSource).toContain('useTransientNotice(songKey)');
    expect(personalToolsSource).toContain('`${originalSong.id}\\0${originalSong.source_url ?? ""}`');
    expect(personalToolsSource).toContain('showMessage("Personal version removed.")');

    expect(mainSource).toContain('const [notice, setNotice, clearNotice] = useTransientNotice();');
    expect(mainSource).toContain('clearNotice();');
    expect(mainSource).toContain("if (!options?.keepNotice) { clearNotice(); clearPlaylistNotice(); }");
    expect(mainSource).toContain("{ keepNotice: true }");
  });
});
