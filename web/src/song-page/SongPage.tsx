import { useEffect, useRef, useState, type CSSProperties } from "react";
import { api } from "../api";
import { useCoverColor } from "./coverColor";
import { QueueSheet } from "./QueueSheet";
import { ShapeModal } from "./ChordShapeModal";
import { RawFallback, SongLines } from "./SongLines";
import {
  capoChordSteps,
  capoSuggestion,
  instrumentForSong,
  mergeChordShapes,
  readSongPageDimension,
  songDirection,
} from "./songPageUtils";

import { ArtistScreen } from "../ArtistScreen";
import { SongRecommendations } from "../SongRecommendations";
import { SongHeader } from "./SongHeader";
import { PersonalVersionTools } from "./PersonalVersionTools";
import type { SongFont } from "../hebrewFont";
import { likedSongIds, likedSourcesForSong } from "../likedSongs";
import { Metronome } from "../Metronome";
import { notesInKey, transposeChord, tuningNotes } from "../music";
import { PlaylistPicker } from "../PlaylistPicker";
import { SongActionsMenu } from "../SongActionsMenu";
import type { ChordShape, Playlist, PlaylistItem, Song } from "../types";
import type { SongQueue } from "../songQueue";
import type { ReaderDisplayPreferences } from "../readerDisplayPreferences";
import "./song-page.css";
import "./hebrew-font.css";

type Library = {
  playlists: Playlist[];
  items: PlaylistItem[];
  songs?: Song[];
  artists?: import("../types").SavedArtist[];
};
type Props = {
  song: Song;
  originalSong: Song;
  library: Library;
  history?: Song[];
  recommendationDiscovery?: number;
  songFont: SongFont;
  displayPreferences: ReaderDisplayPreferences;
  queue: SongQueue;
  onBack: () => void;
  onSong: (song: Song, fallback?: Song[], source?: string) => void;
  onArtist: (artist: string) => void;
  onAddToQueue: (song: Song) => void;
  onQueueMove: (index: number) => void;
  onQueueHistory: (index: number) => void;
  onQueueRemove: (index: number) => void;
  onQueueReorder: (from: number, to: number) => void;
  onQueueClear: () => void;
  onRefresh: () => void;
  onError: (message: string) => void;
  onSavePersonal: (song: Song) => Promise<void>;
  onRestoreOriginal: () => Promise<void>;
  onSubmitCorrection: (song: Song) => Promise<void>;
};

export function SongPage({
  song,
  originalSong,
  library,
  history = [],
  recommendationDiscovery = 50,
  songFont,
  displayPreferences,
  queue,
  onBack,
  onSong,
  onArtist,
  onAddToQueue,
  onQueueMove,
  onQueueHistory,
  onQueueRemove,
  onQueueReorder,
  onQueueClear,
  onRefresh,
  onError,
  onSavePersonal,
  onRestoreOriginal,
  onSubmitCorrection,
}: Props) {
  const [steps, setSteps] = useState(0),
    [usingCapoShapes, setUsingCapoShapes] = useState(false),
    [queueOpen, setQueueOpen] = useState(false),
    [showKeyNotes, setShowKeyNotes] = useState(false),
    [showTuningNotes, setShowTuningNotes] = useState(false),
    [shape, setShape] = useState<{
      name: string;
      data: ChordShape[];
      index: number;
      loading: boolean;
    } | null>(null);
  const [viewingOriginal, setViewingOriginal] = useState(false);
  const shapeLookupId = useRef(0);
  const [sidebarWidth, setSidebarWidth] = useState(() =>
    readSongPageDimension("chords.readerSidebar", 110, 80, 500),
  );
  const [rightInset, setRightInset] = useState(() =>
    readSongPageDimension("chords.readerRightInset", 0, 0, 1200),
  );
  const layoutRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const main = layoutRef.current?.closest("main");
    if (!main) return;
    main.style.setProperty("--song-page-sidebar", `${sidebarWidth}px`);
    main.style.setProperty("--song-page-right-inset", `${rightInset}px`);
    return () => {
      main.style.removeProperty("--song-page-sidebar");
      main.style.removeProperty("--song-page-right-inset");
    };
  }, [sidebarWidth, rightInset]);
  const resizeSongPage = (side: "left" | "right", clientX: number) => {
    const main = layoutRef.current?.closest("main");
    if (!main) return;
    const bounds = main.getBoundingClientRect();
    const available = bounds.width - 40;
    const contentBounds = layoutRef.current!.getBoundingClientRect();
    const currentInset = bounds.right - 20 - contentBounds.right;
    const currentSidebar = contentBounds.left - bounds.left - 20;
    if (side === "left") {
      const next = Math.max(
        80,
        Math.min(500, available - currentInset - 360, Math.round(clientX - bounds.left - 20)),
      );
      setSidebarWidth(next);
      localStorage.setItem("chords.readerSidebar", String(next));
    } else {
      const next = Math.max(
        0,
        Math.min(1200, available - currentSidebar - 360, Math.round(bounds.right - 20 - clientX)),
      );
      setRightInset(next);
      localStorage.setItem("chords.readerRightInset", String(next));
    }
  };
  const activeSong = viewingOriginal ? originalSong : song;
  const coverColor = useCoverColor(activeSong.album_cover_url);
  const liked = likedSongIds(library.playlists, library.items).has(activeSong.id);
  const versions = activeSong.other_versions ?? activeSong.versions ?? [];
  const direction = songDirection(activeSong);
  const displayedKey = activeSong.tonality ? transposeChord(activeSong.tonality, steps) : undefined;
  const capoHint =
    steps !== 0 && displayedKey && activeSong.tonality
      ? capoSuggestion(activeSong.tonality, steps, activeSong.capo ?? 0)
      : undefined;
  const chordSteps = capoChordSteps(steps, capoHint?.capoShift ?? 0, usingCapoShapes);
  const keyNotes = displayedKey ? notesInKey(displayedKey) : [];
  const instrument = instrumentForSong(activeSong);
  const tuning = activeSong.tuning || (instrument === "ukulele" ? "Standard" : undefined);
  const songTuningNotes = tuning ? tuningNotes(tuning, instrument) : [];
  const changeLike = async () => {
    try {
      if (!library.playlists.some((p) => p.id === "liked"))
        await api.createPlaylist("Liked Songs", "liked");
      if (liked) {
        for (const sourceId of likedSourcesForSong(library.playlists, library.items, activeSong.id))
          await api.removeSong(sourceId, activeSong.id);
      } else await api.addSong("liked", activeSong.id, activeSong);
      onRefresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update liked songs.");
    }
  };
  const chooseShape = async (name: string, embedded: ChordShape[]) => {
    const lookupId = ++shapeLookupId.current;
    setShape({ name, data: mergeChordShapes(embedded, []), index: 0, loading: true });
    try {
      const catalog = (await api.shapes(
        name,
        tuning,
        activeSong.source_url,
        instrument,
      )) as ChordShape[];
      if (lookupId === shapeLookupId.current)
        setShape((current) =>
          current
            ? { ...current, data: mergeChordShapes(embedded, catalog), loading: false }
            : current,
        );
    } catch {
      if (lookupId === shapeLookupId.current)
        setShape((current) => (current ? { ...current, loading: false } : current));
    }
  };
  return (
    <>
      <div
        className="song-page-layout"
        ref={layoutRef}
        style={{ "--cover-color": coverColor } as CSSProperties}
      >
        {(["left", "right"] as const).map((side) => (
          <button
            key={side}
            type="button"
            className={`song-page-resize song-page-resize-${side}`}
            aria-label={side === "left" ? "Resize navigation panel" : "Resize song page right edge"}
            title="Drag to resize"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                resizeSongPage(side, event.clientX);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                const bounds = event.currentTarget.getBoundingClientRect();
                resizeSongPage(
                  side,
                  bounds.left + bounds.width / 2 + (event.key === "ArrowRight" ? 40 : -40),
                );
              }
            }}
          />
        ))}
        <SongHeader
          actions={
              <PersonalVersionTools
                song={song}
                originalSong={originalSong}
                viewingOriginal={viewingOriginal}
                setViewingOriginal={setViewingOriginal}
                onSavePersonal={onSavePersonal}
                onRestoreOriginal={onRestoreOriginal}
                onSubmitCorrection={onSubmitCorrection}
                renderMenu={(actions) => (
                  <SongActionsMenu
                    song={activeSong}
                    playlists={library.playlists}
                    refreshLibrary={onRefresh}
                    onError={onError}
                    addToQueue={onAddToQueue}
                    liked={liked}
                    onToggleLike={() => void changeLike()}
                    onViewArtist={() => onArtist(activeSong.artist)}
                    className="song-page-song-menu"
                  >{actions}</SongActionsMenu>
                )}
              />
          }
          activeSong={activeSong}
          onBack={onBack}
          onArtist={onArtist}
          displayedKey={displayedKey}
          usingCapoShapes={usingCapoShapes}
          capoHint={capoHint}
          tuning={tuning}
          showKeyNotes={showKeyNotes}
          showTuningNotes={showTuningNotes}
          setShowKeyNotes={setShowKeyNotes}
          setShowTuningNotes={setShowTuningNotes}
        />
        <div className="song-page-body">
          <section className="song-page-controls" aria-label="Song controls">
            <div className="song-page-actions">
              <button
                className={liked ? "liked" : ""}
                onClick={changeLike}
                aria-label={liked ? "Unlike song" : "Like song"}
              >
                &#9829;
              </button>
              <PlaylistPicker
                trigger={<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>}
                song={activeSong}
                playlists={library.playlists}
                onRefresh={onRefresh}
                onError={onError}
              />
              {queue.songs.length > 0 && (
                <div className="queue-controls" aria-label="Queue navigation">
                  <button type="button" aria-label="Previous song" title="Previous song"
                    disabled={queue.history.length === 0} onClick={() => onQueueHistory(queue.history.length - 1)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM18 5v14L9 12z" /></svg>
                  </button>
                  <button type="button" aria-label={`Open queue, ${queue.songs.length} ${queue.songs.length === 1 ? "song" : "songs"}`} title="Open queue"
                    aria-expanded={queueOpen} onClick={() => setQueueOpen(true)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v2H3zm0 5h18v2H3zm0 5h11v2H3zm13-1 5 3-5 3z" /></svg>
                  </button>
                  <button type="button" aria-label="Next song" title="Next song"
                    disabled={queue.currentIndex >= queue.songs.length - 1 && queue.fallbackSongs.length === 0}
                    onClick={() => onQueueMove(queue.currentIndex + 1)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM6 5l9 7-9 7z" /></svg>
                  </button>
                </div>
              )}
              <div className="transpose-pill" role="group" aria-label="Transpose">
                <button type="button" aria-label="Transpose down" title="Transpose down"
                  onClick={() => { setSteps((x) => Math.max(-11, x - 1)); setUsingCapoShapes(false); }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v15m-5-5 5 5 5-5" /></svg>
                </button>
                <output aria-label={`Transpose ${steps > 0 ? "+" : ""}${steps} semitones`}>{steps > 0 ? `+${steps}` : steps}</output>
                <button type="button" aria-label="Transpose up" title="Transpose up"
                  onClick={() => { setSteps((x) => Math.min(11, x + 1)); setUsingCapoShapes(false); }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5m-5 5 5-5 5 5" /></svg>
                </button>
                <button type="button" aria-label="Reset transpose" title="Reset transpose" disabled={steps === 0}
                  onClick={() => { setSteps(0); setUsingCapoShapes(false); }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2.3 5.7M4 5v6h6" /></svg>
                </button>
              </div>
            </div>
            {showKeyNotes && keyNotes.length > 0 && (
              <div className="key-notes" aria-label={`Notes in ${displayedKey}`}>
                <small>Notes in {displayedKey}</small>
                <strong>{keyNotes.join("  ·  ")}</strong>
              </div>
            )}
            {showTuningNotes && tuning && (
              <div className="key-notes" aria-label={`Notes in ${tuning} tuning`}>
                <small>{tuning}</small>
                <strong>
                  {songTuningNotes.length > 0 ? songTuningNotes.join("  ·  ") : "Notes unavailable"}
                </strong>
              </div>
            )}
            {capoHint && (
              <div className="capo-suggestion" role="group" aria-label="Chord display">
                <div className="capo-suggestion-heading">
                  <strong>Chord display</strong>
                  <span>Sounds in {displayedKey}</span>
                </div>
                <div className="capo-options">
                  <button type="button" aria-pressed={!usingCapoShapes} onClick={() => setUsingCapoShapes(false)}>
                    <strong>{displayedKey} chords</strong><small>Transposed</small>
                  </button>
                  <button type="button" aria-pressed={usingCapoShapes} onClick={() => setUsingCapoShapes(true)}>
                    <strong>{capoHint.shapeKey} shapes</strong><small>{capoHint.capo === 0 ? "No capo" : `Capo ${capoHint.capo}`}</small>
                  </button>
                </div>
              </div>
            )}
            {versions.length > 0 && (
              <details className="versions">
                <summary>Versions ({versions.length})</summary>
                {versions.map((version) => (
                  <button
                    key={String(version.id)}
                    onClick={() =>
                      onSong({
                        id: String(version.id),
                        title: version.song_name || activeSong.title,
                        artist: version.artist_name || activeSong.artist,
                        source_url: version.tab_url,
                        type: version.type,
                        tonality: version.tonality_name,
                        votes: version.votes,
                      })
                    }
                  >
                    {version.type || "Chords"} · v{version.version || "—"}
                  </button>
                ))}
              </details>
            )}
            <Metronome songId={activeSong.id} songBpm={activeSong.bpm} />
          </section>
          <div className="song-page-content-grid">
            <div
              className={`sheet hebrew-font-${songFont} song-font-${songFont}`}
              dir={direction}
              style={
                {
                  "--lyrics-font-size": `${displayPreferences.lyrics}px`,
                  "--chord-font-size": `${displayPreferences.chords}px`,
                } as CSSProperties
              }
            >
              {activeSong.sections?.length ? (
                activeSong.sections.map((section, index) => (
                  <section key={`${section.name}-${index}`}>
                    <h3>{section.name}</h3>
                    <SongLines
                      lines={section.lines}
                      steps={chordSteps}
                      shapes={activeSong.chord_shapes}
                      choose={chooseShape}
                      rtl={direction === "rtl"}
                    />
                  </section>
                ))
              ) : (
                <RawFallback raw={activeSong.raw_content} />
              )}
            </div>
            <button
              type="button"
              className="song-page-artist-card"
              onClick={() => onArtist(activeSong.artist)}
            >
              <span className="song-page-artist-avatar" aria-hidden="true">
                {activeSong.artist.trim().slice(0, 1).toUpperCase()}
              </span>
              <span>
                <small>Artist</small>
                <strong>{activeSong.artist}</strong>
              </span>
            </button>
          </div>
          <SongRecommendations
            song={activeSong}
            librarySongs={library.songs ?? []}
            libraryItems={library.items}
            history={history}
            discovery={recommendationDiscovery}
            openSong={onSong}
            openArtist={onArtist}
            addToQueue={onAddToQueue}
            playlists={library.playlists}
            refreshLibrary={onRefresh}
            onError={onError}
          />
          <ArtistScreen
            artist={activeSong.artist}
            currentSong={activeSong}
            compact
            openSong={onSong}
            openArtist={onArtist}
            addToQueue={onAddToQueue}
            playlists={library.playlists}
            savedArtists={library.artists ?? []}
            refreshLibrary={onRefresh}
            onError={onError}
          />
        </div>
      </div>
      {shape && (
        <ShapeModal
          title={shape.name}
          shapes={shape.data}
          index={shape.index}
          loading={shape.loading}
          select={(index) => setShape((current) => (current ? { ...current, index } : current))}
          close={() => {
            shapeLookupId.current++;
            setShape(null);
          }}
        />
      )}
      {queueOpen && (
        <QueueSheet
          queue={queue}
          move={(index) => {
            onQueueMove(index);
            setQueueOpen(false);
          }}
          restore={(index) => {
            onQueueHistory(index);
            setQueueOpen(false);
          }}
          remove={onQueueRemove}
          reorder={onQueueReorder}
          clear={() => {
            onQueueClear();
            setQueueOpen(false);
          }}
          close={() => setQueueOpen(false)}
        />
      )}
    </>
  );
}
