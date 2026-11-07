import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api } from "./api";
import { ArtistScreen } from "./ArtistScreen";
import { SongRecommendations } from "./SongRecommendations";
import { SongCover } from "./SongCover";
import type { SongFont } from "./hebrewFont";
import { likedSongIds, likedSourcesForSong } from "./likedSongs";
import { Metronome } from "./Metronome";
import { notesInKey, transposeChord, tuningNotes } from "./music";
import { PlaylistPicker } from "./PlaylistPicker";
import { lockPageScroll, SongActionsMenu } from "./SongActionsMenu";
import type {
  ChordShape,
  Instrument,
  Line,
  Playlist,
  PlaylistItem,
  Song,
  SongVersion,
} from "./types";
import type { SongQueue } from "./songQueue";
import type { ReaderDisplayPreferences } from "./readerDisplayPreferences";
import "./reader.css";
import "./hebrew-font.css";

type Library = {
  playlists: Playlist[];
  items: PlaylistItem[];
  songs?: Song[];
  artists?: import("./types").SavedArtist[];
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

export function safeUltimateGuitarUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === "ultimate-guitar.com" || url.hostname.endsWith(".ultimate-guitar.com"))
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

export function safeSourceLink(value?: string): { url: string; label: string } | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return undefined;
    if (url.hostname === "www.tab4u.com") return { url: url.href, label: "Tab4U" };
    if (url.hostname === "ultimate-guitar.com" || url.hostname.endsWith(".ultimate-guitar.com"))
      return { url: url.href, label: "Ultimate Guitar" };
  } catch {
    return undefined;
  }
}

/** Uses provider metadata to select the instrument-specific tuning and shape catalog. */
export function instrumentForSong(song: Pick<Song, "type" | "source_url">): Instrument {
  const metadata = `${song.type ?? ""} ${song.source_url ?? ""}`.toLocaleLowerCase();
  if (metadata.includes("ukulele")) return "ukulele";
  if (metadata.includes("bass")) return "bass";
  return "guitar";
}

export function embeddedShapesForChord(
  shapes: Record<string, ChordShape[]> | undefined,
  chord: string,
  steps: number,
): ChordShape[] {
  return shapes?.[transposeChord(chord, steps)] ?? [];
}

/** Keeps the song's fingering first while adding distinct catalog positions. */
export function mergeChordShapes(embedded: ChordShape[], catalog: ChordShape[]): ChordShape[] {
  const seen = new Set<string>();
  return [...embedded, ...catalog].filter((shape) => {
    if (!shape.frets?.length) return false;
    const key = `${shape.fret ?? shape.base_fret ?? 0}:${shape.frets.join(",")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Keeps the song's original chord shapes and calculates the capo for its transposed key. */
export function capoSuggestion(
  shapeKey: string,
  transposeSteps: number,
  originalCapo = 0,
): { capo: number; capoShift: number; shapeKey: string } | undefined {
  if (
    !notesInKey(shapeKey).length ||
    !Number.isInteger(originalCapo) ||
    originalCapo < 0 ||
    originalCapo > 7
  )
    return undefined;
  const capo = originalCapo + transposeSteps;
  if (capo < 0 || capo > 7) return undefined;
  return { capo, capoShift: transposeSteps, shapeKey };
}

/** Maps sounding-key transposition to the chord names used with a capo. */
export function capoChordSteps(
  transposeSteps: number,
  capo: number,
  useCapoShapes: boolean,
): number {
  return useCapoShapes ? transposeSteps - capo : transposeSteps;
}

export function songDirection(song: Song): "rtl" | "ltr" {
  const text = [
    song.title,
    song.artist,
    ...(song.sections ?? []).flatMap((section) =>
      section.lines.filter((line) => line.type === "lyrics").map((line) => line.text ?? ""),
    ),
  ].join(" ");
  const hebrew = text.match(/[\u0590-\u05ff]/g)?.length ?? 0;
  const latin = text.match(/[a-z]/gi)?.length ?? 0;
  return hebrew > latin ? "rtl" : "ltr";
}

function editableSongText(song: Song): string {
  if (song.raw_content) return song.raw_content;
  return (song.sections ?? [])
    .flatMap((section) =>
      [
        `[${section.name}]`,
        ...section.lines.map((line) => {
          if (line.type === "chords" && line.chords?.length) {
            const chars = [
              ..." ".repeat(
                Math.max(0, ...line.chords.map((chord) => chord.position + chord.chord.length)),
              ),
            ];
            for (const chord of line.chords)
              for (let index = 0; index < chord.chord.length; index += 1)
                chars[chord.position + index] = chord.chord[index];
            return chars.join("");
          }
          return line.text ?? (line.type === "empty" ? "" : (line.lines ?? []).join("\n"));
        }),
      ].join("\n"),
    )
    .join("\n");
}

const personalChordPattern =
  /^[A-G](?:#|b)?(?:maj|min|dim|aug|sus|add|m)?\d*(?:sus\d+|add\d+)?(?:\/[A-G](?:#|b)?)?$/;

/** Parses the editor's chord-above-lyric text into reader lines with stable chord positions. */
export function sectionsFromPersonalText(value: string): NonNullable<Song["sections"]> {
  const sections: NonNullable<Song["sections"]> = [];
  let section = { name: "Verse", lines: [] as Line[] };
  const flush = () => {
    if (section.lines.length) sections.push(section);
  };
  for (const text of value.replaceAll("\r", "").split("\n")) {
    const heading = text.match(/^\[(.{1,80})\]$/);
    if (heading) {
      flush();
      section = { name: heading[1], lines: [] };
      continue;
    }
    if (!text.trim()) {
      section.lines.push({ type: "empty" });
      continue;
    }
    const tokens = [...text.matchAll(/\S+/g)];
    if (tokens.length && tokens.every((token) => personalChordPattern.test(token[0]))) {
      section.lines.push({
        type: "chords",
        chords: tokens.map((token) => ({ chord: token[0], position: token.index ?? 0 })),
      });
    } else section.lines.push({ type: "lyrics", text });
  }
  flush();
  if (!sections.length) sections.push(section);
  return sections;
}

export function chordDisplayOffsets(
  chords: { chord: string; position: number }[],
  names: string[],
  rtl: boolean,
  minimumWidth = 0,
): number[] {
  const lineWidth = Math.max(
    minimumWidth,
    ...chords.map((chord, index) => chord.position + names[index].length),
  );
  const raw = chords.map((chord, index) =>
    rtl ? lineWidth - chord.position - names[index].length : chord.position,
  );
  const offsets = raw.slice();
  let end = -1;
  [...raw.keys()]
    .sort((left, right) => raw[left] - raw[right])
    .forEach((index) => {
      offsets[index] = Math.max(raw[index], end + 1);
      end = offsets[index] + names[index].length;
    });
  return offsets;
}

/** Splits a chord-and-lyric line into rows while keeping chord positions relative to each lyric row. */
export function wrapChordedLine(
  chords: { chord: string; position: number }[],
  names: string[],
  lyrics: string,
  columns: number,
  rtl: boolean,
) {
  const width = Math.max(1, columns);
  const count = Math.max(
    lyrics.length,
    ...chords.map((chord, index) => chord.position + names[index].length),
  );
  return Array.from({ length: Math.max(1, Math.ceil(count / width)) }, (_, row) => {
    const start = row * width,
      end = Math.min(count, start + width);
    const local = chords.flatMap((chord, index) =>
      chord.position >= start && chord.position < end
        ? [
            {
              chord: names[index],
              source: chord.chord,
              position: chord.position - start,
              name: names[index],
            },
          ]
        : [],
    );
    const localOffsets = chordDisplayOffsets(
      local,
      local.map((chord) => chord.name),
      rtl,
      end - start,
    );
    return {
      lyrics: lyrics.slice(start, end),
      chords: local.map((chord, index) => ({
        chord: chord.chord,
        source: chord.source,
        position: localOffsets[index],
      })),
    };
  });
}

type DisplayBarre = { fret: number; startString: number; endString: number };
export type ChordShapeDisplay = {
  frets: number[];
  fingers: number[];
  baseFret: number;
  fretCount: number;
  barres: DisplayBarre[];
};

export function chordShapeDisplay(shape: ChordShape, minFretCount = 5): ChordShapeDisplay {
  const sourceFrets = shape.frets ?? [];
  const frets = sourceFrets.slice().reverse();
  const fingers = sourceFrets.map(
    (_, index) => shape.fingers?.[sourceFrets.length - 1 - index] ?? 0,
  );
  const positiveFrets = frets.filter((fret) => fret > 0);
  const requestedBaseFret = shape.fret ?? shape.base_fret ?? 0;
  const baseFret =
    requestedBaseFret > 1
      ? requestedBaseFret
      : positiveFrets.some((fret) => fret > 5)
        ? Math.min(...positiveFrets)
        : 1;
  const displayedFrets = frets.map((fret) =>
    fret > 0 && baseFret > 1 ? fret - baseFret + 1 : fret,
  );
  const fretCount = Math.min(
    10,
    Math.max(minFretCount, ...displayedFrets.filter((fret) => fret > 0), minFretCount),
  );
  const stringCount = frets.length;
  const barres = (shape.list_capos ?? shape.listCapos ?? []).flatMap((capo) => {
    const sourceFret = capo.fret,
      sourceStart = capo.startString ?? capo.start_string,
      sourceEnd = capo.lastString ?? capo.last_string;
    if (sourceFret == null || sourceStart == null || sourceEnd == null) return [];
    const fret = sourceFret > 0 && baseFret > 1 ? sourceFret - baseFret + 1 : sourceFret;
    const startString = stringCount - 1 - Math.max(sourceStart, sourceEnd);
    const endString = stringCount - 1 - Math.min(sourceStart, sourceEnd);
    return fret >= 1 && fret <= fretCount && startString >= 0 && endString < stringCount
      ? [{ fret, startString, endString }]
      : [];
  });
  return { frets: displayedFrets, fingers, baseFret, fretCount, barres };
}

/** Restore a bounded desktop reader layout preference. */
export function readReaderDimension(
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof localStorage === "undefined") return fallback;
  const value = localStorage.getItem(key);
  if (value === null || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

export function ReaderScreen({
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
  const [viewingOriginal, setViewingOriginal] = useState(false),
    [editing, setEditing] = useState(false),
    [draft, setDraft] = useState(""),
    [editTitle, setEditTitle] = useState(""),
    [editArtist, setEditArtist] = useState(""),
    [message, setMessage] = useState("");
  const shapeLookupId = useRef(0);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [sidebarWidth, setSidebarWidth] = useState(() =>
    readReaderDimension("chords.readerSidebar", 110, 80, 500),
  );
  const [rightInset, setRightInset] = useState(() =>
    readReaderDimension("chords.readerRightInset", 0, 0, 1200),
  );
  const layoutRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const main = layoutRef.current?.closest("main");
    if (!main) return;
    main.style.setProperty("--reader-sidebar", `${sidebarWidth}px`);
    main.style.setProperty("--reader-right-inset", `${rightInset}px`);
    return () => {
      main.style.removeProperty("--reader-sidebar");
      main.style.removeProperty("--reader-right-inset");
    };
  }, [sidebarWidth, rightInset]);
  useEffect(() => {
    const title = titleRef.current;
    const container = title?.parentElement;
    if (!title || !container) return;
    const fit = () => {
      title.className = "reader-title-large";
      if (title.scrollWidth > title.clientWidth) {
        title.className = "reader-title-small";
        if (title.scrollWidth > title.clientWidth) title.className = "reader-title-wrapped";
      }
    };
    const observer = new ResizeObserver(fit);
    observer.observe(container);
    fit();
    document.fonts.ready.then(fit);
    return () => observer.disconnect();
  }, [song.title, originalSong.title, viewingOriginal]);
  const resizeReader = (side: "left" | "right", clientX: number) => {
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
  const liked = likedSongIds(library.playlists, library.items).has(activeSong.id);
  const versions = activeSong.other_versions ?? activeSong.versions ?? [];
  const sourceLink = safeSourceLink(activeSong.source_url);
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
      <div className="reader-layout" ref={layoutRef}>
        {(["left", "right"] as const).map((side) => (
          <button
            key={side}
            type="button"
            className={`reader-resize reader-resize-${side}`}
            aria-label={side === "left" ? "Resize navigation panel" : "Resize song page right edge"}
            title="Drag to resize"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                resizeReader(side, event.clientX);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                const bounds = event.currentTarget.getBoundingClientRect();
                resizeReader(
                  side,
                  bounds.left + bounds.width / 2 + (event.key === "ArrowRight" ? 40 : -40),
                );
              }
            }}
          />
        ))}
        <section className="reader-hero" aria-label="Song details">
          <button className="reader-back" onClick={onBack} aria-label="Back">
            &#8249;
          </button>
          <SongCover title={activeSong.title} url={activeSong.album_cover_url} />
          <div className="reader-hero-info">
            <span>Song</span>
            <h1 ref={titleRef}>{activeSong.title}</h1>
            <div className="reader-info-line">
              <button
                type="button"
                className="reader-artist"
                onClick={() => onArtist(activeSong.artist)}
              >
                {activeSong.artist}
              </button>
              <div className="song-meta">
                {displayedKey && (
                  <button
                    className="key-notes-trigger"
                    aria-expanded={showKeyNotes}
                    onClick={() => setShowKeyNotes((value) => !value)}
                  >
                    Key {displayedKey}
                  </button>
                )}
                {usingCapoShapes && capoHint ? (
                  <span>Capo {capoHint.capo}</span>
                ) : (
                  activeSong.capo != null && <span>Capo {activeSong.capo}</span>
                )}
                {tuning && (
                  <button
                    className="key-notes-trigger"
                    aria-expanded={showTuningNotes}
                    onClick={() => setShowTuningNotes((value) => !value)}
                  >
                    {tuning}
                  </button>
                )}
                <span>♬ {activeSong.votes ?? 0}</span>
                {sourceLink && (
                  <a
                    className="source-link"
                    href={sourceLink.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {sourceLink.label} ↗
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>
        <section className="reader-controls" aria-label="Song controls">
          <div className="reader-actions">
            <button
              className={liked ? "liked" : ""}
              onClick={changeLike}
              aria-label={liked ? "Unlike song" : "Like song"}
            >
              &#9829;
            </button>
            <PlaylistPicker
              song={activeSong}
              playlists={library.playlists}
              onRefresh={onRefresh}
              onError={onError}
            />
            <SongActionsMenu
              song={activeSong}
              playlists={library.playlists}
              refreshLibrary={onRefresh}
              onError={onError}
              addToQueue={onAddToQueue}
              liked={liked}
              onToggleLike={() => void changeLike()}
              onViewArtist={() => onArtist(activeSong.artist)}
              className="reader-song-menu"
            />
          </div>
          <details className="personal-song-tools">
            <summary>Personal version</summary>
            <div>
              <button
                type="button"
                onClick={() => {
                  setViewingOriginal((value) => !value);
                  setMessage("");
                }}
              >
                {viewingOriginal ? "Show my version" : "Show original"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft(editableSongText(song));
                  setEditTitle(song.title);
                  setEditArtist(song.artist);
                  setEditing(true);
                  setMessage("");
                }}
              >
                Edit my version
              </button>
              {song !== originalSong && (
                <button
                  type="button"
                  onClick={() =>
                    void onRestoreOriginal()
                      .then(() => {
                        setViewingOriginal(false);
                        setMessage("Personal version removed.");
                      })
                      .catch((error) =>
                        setMessage(
                          error instanceof Error
                            ? error.message
                            : "Could not restore the original.",
                        ),
                      )
                  }
                >
                  Restore original
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  void onSubmitCorrection(song)
                    .then(() => setMessage("Correction submitted for review."))
                    .catch((error) =>
                      setMessage(
                        error instanceof Error ? error.message : "Could not submit correction.",
                      ),
                    )
                }
              >
                Submit as correction
              </button>
              {message && <small role="status">{message}</small>}
            </div>
          </details>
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
          <div className="transpose">
            <span>Transpose</span>
            <button
              aria-label="Transpose down"
              onClick={() => {
                setSteps((x) => Math.max(-11, x - 1));
                setUsingCapoShapes(false);
              }}
            >
              −
            </button>
            <b>{steps > 0 ? `+${steps}` : steps}</b>
            <button
              aria-label="Transpose up"
              onClick={() => {
                setSteps((x) => Math.min(11, x + 1));
                setUsingCapoShapes(false);
              }}
            >
              +
            </button>
            <button
              className="transpose-reset"
              onClick={() => {
                setSteps(0);
                setUsingCapoShapes(false);
              }}
              disabled={steps === 0}
            >
              Reset
            </button>
          </div>
          {capoHint && (
            <div className={`capo-suggestion${usingCapoShapes ? " active" : ""}`}>
              <span>
                Target key <strong>{displayedKey}</strong>
              </span>
              <button
                type="button"
                aria-pressed={usingCapoShapes}
                onClick={() => setUsingCapoShapes((value) => !value)}
              >
                {usingCapoShapes
                  ? `Show ${displayedKey} chords`
                  : `Use ${capoHint.shapeKey} shapes · Capo ${capoHint.capo}`}
              </button>
              {usingCapoShapes && (
                <small>
                  These chord shapes sound in {displayedKey} with capo {capoHint.capo}.
                </small>
              )}
            </div>
          )}
          {queue.songs.length > 0 && (
            <div className="queue-controls">
              <button
                type="button"
                disabled={queue.history.length === 0}
                onClick={() => onQueueHistory(queue.history.length - 1)}
              >
                ‹ Previous
              </button>
              <button type="button" aria-expanded={queueOpen} onClick={() => setQueueOpen(true)}>
                Queue · {queue.songs.length}
              </button>
              <button
                type="button"
                disabled={
                  queue.currentIndex >= queue.songs.length - 1 && queue.fallbackSongs.length === 0
                }
                onClick={() => onQueueMove(queue.currentIndex + 1)}
              >
                Next ›
              </button>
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
        <div className="reader-content-grid">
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
            className="reader-artist-card"
            onClick={() => onArtist(activeSong.artist)}
          >
            <span className="reader-artist-avatar" aria-hidden="true">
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
      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(false)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="personal-song-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="close"
              onClick={() => setEditing(false)}
              aria-label="Close editor"
            >
              ×
            </button>
            <h2 id="personal-song-title">Edit personal version</h2>
            <label>
              Title
              <input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} />
            </label>
            <label>
              Artist
              <input value={editArtist} onChange={(event) => setEditArtist(event.target.value)} />
            </label>
            <label>
              Song content
              <textarea
                rows={18}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <small>
              Put chord names on their own lines above lyrics. Use [Section name] to label sections.
            </small>
            <button
              type="button"
              onClick={() => {
                const edited = {
                  ...song,
                  title: editTitle.trim() || song.title,
                  artist: editArtist.trim() || song.artist,
                  sections: sectionsFromPersonalText(draft),
                  raw_content: undefined,
                };
                void onSavePersonal(edited)
                  .then(() => {
                    setViewingOriginal(false);
                    setEditing(false);
                    setMessage("Personal version saved.");
                  })
                  .catch((error) =>
                    setMessage(
                      error instanceof Error
                        ? error.message
                        : "Could not save your personal version.",
                    ),
                  );
              }}
            >
              Save personal version
            </button>
          </section>
        </div>
      )}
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

export function QueueSheet({
  queue,
  move,
  restore,
  remove,
  reorder,
  clear,
  close,
}: {
  queue: SongQueue;
  move: (index: number) => void;
  restore: (index: number) => void;
  remove: (index: number) => void;
  reorder: (from: number, to: number) => void;
  clear: () => void;
  close: () => void;
}) {
  const visibleSongs =
    queue.currentIndex >= 0 ? queue.songs.slice(queue.currentIndex) : queue.songs;
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const sheet = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const dismiss = (afterClose: () => void = close) => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      afterClose();
      return;
    }
    setClosing(true);
    timer.current = setTimeout(afterClose, 220);
  };

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const unlock = lockPageScroll(document.body, window);
    sheet.current?.querySelector<HTMLElement>("button:not([disabled])")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
      }
      if (event.key !== "Tab" || !sheet.current) return;
      const targets = Array.from(
        sheet.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      const first = targets[0],
        last = targets[targets.length - 1];
      if (!first) {
        event.preventDefault();
        sheet.current.focus();
      } else if (
        event.shiftKey &&
        (document.activeElement === first || !sheet.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !sheet.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("keydown", onKeyDown);
      unlock();
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div
      className={`modal-backdrop queue-backdrop${closing ? " is-closing" : ""}`}
      onClick={() => dismiss()}
    >
      <section
        ref={sheet}
        tabIndex={-1}
        className="queue-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="queue-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="queue-heading">
          <div>
            <p>UP NEXT</p>
            <h2 id="queue-title">Queue</h2>
          </div>
          <button type="button" aria-label="Close queue" onClick={() => dismiss()}>
            ×
          </button>
        </div>
        {queue.history.length > 0 && (
          <>
            <div className="queue-section-title">
              <h3>Recently played</h3>
            </div>
            <div className="queue-history">
              {[...queue.history].reverse().map((item, offset) => {
                const index = queue.history.length - 1 - offset;
                return (
                  <button
                    type="button"
                    key={`${item.id}-${item.source_url}-${index}`}
                    onClick={() => dismiss(() => restore(index))}
                  >
                    <span>{item.title}</span>
                    <small>{item.artist}</small>
                  </button>
                );
              })}
            </div>
          </>
        )}
        <div className="queue-section-title">
          <h3>{queue.source || "Your queue"}</h3>
          {visibleSongs.length > 0 && (
            <button type="button" onClick={() => dismiss(clear)}>
              Clear
            </button>
          )}
        </div>
        {visibleSongs.length === 0 ? (
          <div className="empty">
            Your queue is empty. Use the three-dot menu on any song to add it here.
          </div>
        ) : (
          <ol className="queue-list">
            {visibleSongs.map((item, offset) => {
              const index = queue.currentIndex >= 0 ? queue.currentIndex + offset : offset;
              const current = index === queue.currentIndex;
              return (
                <li
                  key={`${item.id}-${item.source_url}-${index}`}
                  className={current ? "current" : ""}
                >
                  <button
                    type="button"
                    className="queue-song"
                    onClick={() => dismiss(() => move(index))}
                  >
                    <strong>{item.title}</strong>
                    <small>
                      {item.artist}
                      {current ? " · Now playing" : ""}
                    </small>
                  </button>
                  <span>
                    <button
                      type="button"
                      aria-label={`Move ${item.title} up`}
                      disabled={current || index === 0}
                      onClick={() => reorder(index, index - 1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${item.title} down`}
                      disabled={index === queue.songs.length - 1}
                      onClick={() => reorder(index, index + 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.title}`}
                      onClick={() => remove(index)}
                    >
                      ×
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}

function SongLines({
  lines,
  steps,
  shapes,
  choose,
  rtl,
}: {
  lines: Line[];
  steps: number;
  shapes?: Record<string, ChordShape[]>;
  choose: (name: string, data: ChordShape[]) => void;
  rtl: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(48);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const width = element.clientWidth;
      const fontSize = Number.parseFloat(getComputedStyle(element).fontSize) || 15;
      setColumns(Math.max(1, Math.floor(width / (fontSize * 0.61))));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const rendered: import("react").ReactNode[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.type === "chords" && lines[index + 1]?.type === "lyrics") {
      rendered.push(
        <ChordedLine
          key={index}
          line={line}
          lyrics={lines[index + 1].text ?? ""}
          columns={columns}
          steps={steps}
          shapes={shapes}
          choose={choose}
          rtl={rtl}
        />,
      );
      index += 1;
    } else
      rendered.push(
        <SongLine
          key={index}
          line={line}
          steps={steps}
          shapes={shapes}
          choose={choose}
          rtl={rtl}
        />,
      );
  }
  return (
    <div className="song-lines" ref={container}>
      {rendered}
    </div>
  );
}

function ChordedLine({
  line,
  lyrics,
  columns,
  steps,
  shapes,
  choose,
  rtl,
}: {
  line: Line;
  lyrics: string;
  columns: number;
  steps: number;
  shapes?: Record<string, ChordShape[]>;
  choose: (name: string, data: ChordShape[]) => void;
  rtl: boolean;
}) {
  const chords = line.chords ?? [];
  const names = chords.map((chord) => transposeChord(chord.chord, steps));
  const rows = wrapChordedLine(chords, names, lyrics, columns, rtl);
  return (
    <div className="chorded-line">
      {rows.map((row, index) => (
        <div key={index}>
          <div className="chords">
            {row.chords.map((chord, chordIndex) => (
              <button
                key={chordIndex}
                dir="ltr"
                style={rtl ? { right: `${chord.position}ch` } : { left: `${chord.position}ch` }}
                onClick={() =>
                  choose(chord.chord, embeddedShapesForChord(shapes, chord.source, steps))
                }
              >
                {chord.chord}
              </button>
            ))}
          </div>
          <pre>{row.lyrics}</pre>
        </div>
      ))}
    </div>
  );
}

function SongLine({
  line,
  steps,
  shapes,
  choose,
  rtl,
}: {
  line: Line;
  steps: number;
  shapes?: Record<string, ChordShape[]>;
  choose: (name: string, data: ChordShape[]) => void;
  rtl: boolean;
}) {
  if (line.type === "empty") return <div className="empty-line" />;
  if (line.type === "tab")
    return <pre className="tab">{(line.lines ?? [line.text ?? ""]).join("\n")}</pre>;
  if (line.type === "lyrics") return <pre>{line.text}</pre>;
  const chords = line.chords ?? [];
  const names = chords.map((chord) => transposeChord(chord.chord, steps));
  const offsets = chordDisplayOffsets(chords, names, rtl);
  return (
    <div className="chords">
      {chords.map((chord, index) => {
        const name = names[index],
          offset = offsets[index];
        return (
          <button
            key={index}
            dir="ltr"
            style={rtl ? { right: `${offset}ch` } : { left: `${offset}ch` }}
            onClick={() => choose(name, embeddedShapesForChord(shapes, chord.chord, steps))}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}

function RawFallback({ raw }: { raw?: string }) {
  return (
    <pre className="raw-content">
      {raw || "This song has not been hydrated yet. Choose another version or try again later."}
    </pre>
  );
}

export function ShapeModal({
  title,
  shapes,
  index,
  loading = false,
  select,
  close,
}: {
  title: string;
  shapes: ChordShape[];
  index: number;
  loading?: boolean;
  select: (index: number) => void;
  close: () => void;
}) {
  const shape = shapes[index],
    display = shape ? chordShapeDisplay(shape) : undefined;
  return (
    <div className="modal-backdrop" onClick={close}>
      <div
        className="modal chord-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`${title} chord shape`}
        onClick={(event) => event.stopPropagation()}
      >
        <button className="close" onClick={close} aria-label="Close">
          ×
        </button>
        <p>CHORD</p>
        <h2>{title}</h2>
        {display ? (
          <ChordDiagram title={title} display={display} />
        ) : (
          <small>
            {loading ? "Loading chord positions…" : "No fingering was supplied for this chord."}
          </small>
        )}
        <div className="shape-picker">
          <button
            onClick={() => select(Math.max(0, index - 1))}
            disabled={index === 0}
            aria-label="Previous shape"
          >
            ‹
          </button>
          <span>
            {shapes.length ? index + 1 : 0} / {shapes.length}
          </span>
          <button
            onClick={() => select(Math.min(shapes.length - 1, index + 1))}
            disabled={index >= shapes.length - 1}
            aria-label="Next shape"
          >
            ›
          </button>
        </div>
        {loading && shapes.length > 0 && <small role="status">Loading more positions…</small>}
      </div>
    </div>
  );
}

function ChordDiagram({ title, display }: { title: string; display: ChordShapeDisplay }) {
  const width = 240,
    left = 45,
    right = 195,
    top = 38,
    gap = 36,
    stringGap = display.frets.length > 1 ? (right - left) / (display.frets.length - 1) : 0;
  const height = top + display.fretCount * gap + 18;
  const x = (string: number) => left + string * stringGap;
  const hasBarre = (string: number, fret: number) =>
    display.barres.some(
      (barre) => barre.fret === fret && string >= barre.startString && string <= barre.endString,
    );
  return (
    <svg
      className="diagram"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Fret diagram for ${title}`}
    >
      {Array.from({ length: display.fretCount + 1 }, (_, fret) => (
        <line
          key={`f${fret}`}
          className={fret === 0 && display.baseFret === 1 ? "nut" : "fret"}
          x1={left}
          x2={right}
          y1={top + fret * gap}
          y2={top + fret * gap}
        />
      ))}
      {display.frets.map((_, string) => (
        <line
          key={`s${string}`}
          className="string"
          x1={x(string)}
          x2={x(string)}
          y1={top}
          y2={top + display.fretCount * gap}
        />
      ))}
      {display.baseFret > 1 && (
        <text className="base-fret" x={left - 13} y={top + gap * 0.65}>
          {display.baseFret}
        </text>
      )}
      {display.barres.map((barre, i) => (
        <line
          key={`b${i}`}
          className="barre"
          x1={x(barre.startString)}
          x2={x(barre.endString)}
          y1={top + (barre.fret - 0.5) * gap}
          y2={top + (barre.fret - 0.5) * gap}
        />
      ))}
      {display.frets.map((fret, string) =>
        fret <= 0 ? (
          <text key={`m${string}`} className="marker" x={x(string)} y={22}>
            {fret === 0 ? "O" : "X"}
          </text>
        ) : (
          !hasBarre(string, fret) && (
            <g key={`d${string}`}>
              <circle className="finger-dot" cx={x(string)} cy={top + (fret - 0.5) * gap} r={10} />
              {display.fingers[string] > 0 && (
                <text className="finger-number" x={x(string)} y={top + (fret - 0.5) * gap + 4}>
                  {display.fingers[string]}
                </text>
              )}
            </g>
          )
        ),
      )}
    </svg>
  );
}
