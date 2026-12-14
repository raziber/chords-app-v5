import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPreferenceSaver, PREFERENCE_SAVE_DELAY_MS } from './preferenceSync';

afterEach(() => { vi.useRealTimers(); });

describe('preference saver', () => {
  it('saves only the latest value after rapid changes', async () => {
    vi.useFakeTimers();
    const save = vi.fn().mockResolvedValue(undefined);
    const saver = createPreferenceSaver({ save, onError: vi.fn() });

    saver.schedule({ size: 15 });
    saver.schedule({ size: 16 });
    saver.schedule({ size: 18 });
    expect(save).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(PREFERENCE_SAVE_DELAY_MS);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ size: 18 });
  });

  it('ignores a failure from a save that a later change replaced', async () => {
    vi.useFakeTimers();
    let rejectFirst: (cause: Error) => void = () => undefined;
    const save = vi.fn()
      .mockImplementationOnce(() => new Promise((_, reject) => { rejectFirst = reject; }))
      .mockResolvedValueOnce(undefined);
    const onError = vi.fn();
    const saver = createPreferenceSaver({ save, onError });

    saver.schedule({ size: 15 });
    await vi.advanceTimersByTimeAsync(PREFERENCE_SAVE_DELAY_MS);
    saver.schedule({ size: 18 });
    await vi.advanceTimersByTimeAsync(PREFERENCE_SAVE_DELAY_MS);
    rejectFirst(new Error('network'));
    await Promise.resolve();
    await Promise.resolve();

    expect(onError).not.toHaveBeenCalled();
    expect(save).toHaveBeenLastCalledWith({ size: 18 });
  });

  it('reports a failure from the latest save', async () => {
    vi.useFakeTimers();
    const save = vi.fn().mockRejectedValue(new Error('network'));
    const onError = vi.fn();
    const saver = createPreferenceSaver({ save, onError });

    saver.schedule({ size: 18 });
    await vi.advanceTimersByTimeAsync(PREFERENCE_SAVE_DELAY_MS);
    await Promise.resolve();

    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('flushes a waiting save when disposed', async () => {
    vi.useFakeTimers();
    const save = vi.fn().mockResolvedValue(undefined);
    const saver = createPreferenceSaver({ save, onError: vi.fn() });

    saver.schedule({ size: 20 });
    saver.dispose();
    await Promise.resolve();

    expect(save).toHaveBeenCalledWith({ size: 20 });
  });
});
