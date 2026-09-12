import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const response = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let api: typeof import('./api').api;
beforeEach(async () => { vi.stubEnv('VITE_AWS_API_BASE_URL', 'https://api.example'); vi.stubEnv('VITE_GOOGLE_WEB_CLIENT_ID', 'test-client'); vi.resetModules(); api = (await import('./api')).api; });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('AWS API contracts', () => {
  it('unwraps GET song envelope', async () => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ song: { id: 'abc', title: 'Song', artist: 'Artist' } }))); expect(await api.song('abc')).toMatchObject({ id: 'abc', title: 'Song' }); });
  it('accepts successful empty playlist item responses', async () => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(undefined, 204))); await expect(api.addSong('liked', 'abc')).resolves.toBeUndefined(); await expect(api.removeSong('liked', 'abc')).resolves.toBeUndefined(); });
  it('sends the reserved liked playlist payload', async () => { const fetchMock = vi.fn().mockResolvedValue(response({ id: 'liked', name: 'Liked Songs', kind: 'liked' })); vi.stubGlobal('fetch', fetchMock); await api.createPlaylist('Liked Songs', 'liked'); expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ id: 'liked', name: 'Liked Songs', kind: 'liked' }); });
});
