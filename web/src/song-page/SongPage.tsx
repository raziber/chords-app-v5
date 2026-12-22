import { PlusIcon, PreviousIcon, QueueFilledIcon, NextIcon } from '../icons';
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { api, getToken, isDemo } from "../api";
import { DRAFT_PREVIEW_SONG_ID } from "../create-song/songEditorModel";
import { chordShapeCache, prefetchSongChordShapes } from "./chordShapeCache";
import { useCoverColor } from "./coverColor";
import { QueueSheet } from "./QueueSheet";
import { ShapeModal } from "./ChordShapeModal";
import { RailChordDiagrams } from "./RailChordDiagrams";
import { StrummingPatterns } from "./StrummingPatterns";
import {
  createRailExpandedChordsController,
  shouldExpandChordInRail,
  type ExpandedRailChord,
  type RailChordLookup,
  type RailExpandedChordsController,
} from "./railExpandedChords";
import { RawFallback, SongLines } from "./SongLines";
import { SectionDirectionIndicator, SongInfoSection } from "./SongSectionParts";
import {
  instrumentForSong,
  lookupEmbeddedShapes,
  mergeChordShapes,
  safeSourceLink,
  songDirection,
} from "./songPageUtils";

import { ArtistCover } from "../ArtistCover";
import { ArtistScreen } from "../ArtistScreen";
import { SongCover } from "../SongCover";
import { SongRecommendations } from "../SongRecommendations";
import { SongHeader, SongFontSizeControl } from "./SongHeader";
import { PersonalVersionTools } from "./PersonalVersionTools";
import { songFontFamily, sourceFontForSong, type SongFont } from "../hebrewFont";
import { READER_SIZE_RANGE } from "../readerDisplayPreferences";
import { isInfoSection, resolveSongSections, sectionDirectionIndicator, songSectionClass } from "./sectionStyle";
import { uniqueSongChordEntries } from "./uniqueChords";
import { likedSongIds, likedSourcesForSong } from "../likedSongs";
import { createOptimisticLikeController, type OptimisticLikeController } from "./optimisticLike";
import { Metronome, useMetronomePresentation } from "../Metronome";
import { DEFAULT_BPM, songBpm } from "../tempo";
import { displayChordName, notesInKey, transposeChord, tuningNotes } from "../music";
import { PlaylistPicker } from "../PlaylistPicker";
import { SongActionsMenu } from "../SongActionsMenu";
import type { ChordShape, Playlist, PlaylistItem, Song } from "../types";
import { queueHasNext, type SongQueue } from "../songQueue";
import type { ReaderDisplayPreferences } from "../readerDisplayPreferences";
import packageInfo from "../../package.json";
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
  headingFont: SongFont;
  displayPreferences: ReaderDisplayPreferences;
  queue: SongQueue;
  onBack?: () => void;
  onSong: (song: Song, fallback?: Song[], source?: string) => void;
  onArtist: (artist: string) => void;
  onAddToQueue: (song: Song) => void;
  onQueueMove: (index: number) => void;
  onQueueHistory: (index: number) => void;
  onQueueAddFromHistory?: (historyIndex: number, targetIndex?: number) => void;
  onQueueRemove: (index: number) => void;
  onQueueReorder: (from: number, to: number) => void;
  onQueueClear: () => void;
  onRefresh: () => void | Promise<void>;
  onError: (message: string) => void;
  sheetPending?: boolean;
  onSavePersonal: (song: Song) => Promise<void>;
  onRestoreOriginal: () => Promise<void>;
  onSubmitCorrection: (song: Song) => Promise<void>;
  onLyricsSize?: (value: number) => void;
  /** Marks the reader as showing a saved draft or an unsaved editor preview. */
  draftMode?: "preview" | "draft";
  /** Returns to the editor (preview) or opens the saved draft for editing. */
  onEditDraft?: () => void;
  /** Opens the full song editor to update a saved user-owned song in place. */
  onEditSong?: (song: Song) => void;
  onEditPersonalVersion?: (song: Song) => void;
};

/** Classifies which action menu a song uses on SongPage: draft, user-owned song, or catalog song. */
export function songMenuMode(
  song: Pick<Song, "status" | "user_owned">,
  originalSong: Pick<Song, "user_owned">,
  draftMode?: "preview" | "draft",
): "draft" | "own" | "catalog" {
  if (song.status === "draft" || Boolean(draftMode)) return "draft";
  if (song.user_owned || originalSong.user_owned) return "own";
  return "catalog";
}

export function SongPage({
  song,
  originalSong,
  library,
  history = [],
  recommendationDiscovery = 50,
  songFont,
  headingFont,
  displayPreferences,
  queue,
  onSong,
  onArtist,
  onAddToQueue,
  onQueueMove,
  onQueueHistory,
  onQueueAddFromHistory,
  onQueueRemove,
  onQueueReorder,
  onQueueClear,
  onRefresh,
  onError,
  sheetPending = false,
  onSavePersonal,
  onRestoreOriginal,
  onSubmitCorrection,
  onLyricsSize,
  draftMode,
  onEditDraft,
  onEditSong,
  onEditPersonalVersion,
}: Props) {
  const [steps, setSteps] = useState(0),
    [queueOpen, setQueueOpen] = useState(false),
    [showKeyNotes, setShowKeyNotes] = useState(false),
    [showMetronome, setShowMetronome] = useState(false),
    [bpm, setBpm] = useState(() => songBpm(song.bpm) ?? DEFAULT_BPM),
    [showTuningNotes, setShowTuningNotes] = useState(false),
    [shape, setShape] = useState<{
      name: string;
      data: ChordShape[];
      index: number;
      loading: boolean;
    } | null>(null);
  const [viewingOriginal, setViewingOriginal] = useState(false);
  const [metronomeStopSignal, setMetronomeStopSignal] = useState(0);
  const [strummingStopSignal, setStrummingStopSignal] = useState(0);
  const metronomePresentation = useMetronomePresentation();
  const metronomePanelOpen = showMetronome && metronomePresentation === "panel";
  const railLayout = shouldExpandChordInRail(metronomePresentation);
  const shapeLookupId = useRef(0);
  const activeSong = viewingOriginal ? originalSong : song;
  const menuMode = songMenuMode(activeSong, originalSong, draftMode);
  const isDraft = menuMode === "draft";
  const isOwnSong = menuMode === "own";
  const isDraftPreview = draftMode === "preview";
  const isUnsavedDraft = isDraft && activeSong.id === DRAFT_PREVIEW_SONG_ID;
  const draftLabel = isDraft ? (isDraftPreview ? "Draft preview" : "Draft") : undefined;
  const canQueryRemote = isDemo || Boolean(getToken());
  const sourceLink = safeSourceLink(activeSong.source_url);
  const coverColor = useCoverColor(activeSong.album_cover_url);
  const serverLiked = likedSongIds(library.playlists, library.items).has(activeSong.id);
  const [liked, setLiked] = useState(serverLiked);
  const [expandedRailChords, setExpandedRailChords] = useState<ExpandedRailChord[]>([]);
  const mountedRef = useRef(true);
  const likedSongIdRef = useRef(activeSong.id);
  const railSongKeyRef = useRef(`${activeSong.id}\0${activeSong.source_url ?? ""}`);
  const ensuredLikedPlaylist = useRef(false);
  const latestLikeContext = useRef({ library, onRefresh, onError });
  latestLikeContext.current = { library, onRefresh, onError };
  const likeControllerRef = useRef<OptimisticLikeController | null>(null);
  if (!likeControllerRef.current) {
    likeControllerRef.current = createOptimisticLikeController(serverLiked, (next) => {
      if (mountedRef.current) setLiked(next);
    });
  }
  const railChordsControllerRef = useRef<RailExpandedChordsController | null>(null);
  if (!railChordsControllerRef.current) {
    railChordsControllerRef.current = createRailExpandedChordsController((next) => {
      if (mountedRef.current) setExpandedRailChords(next);
    });
  }
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      railChordsControllerRef.current?.dispose();
    };
  }, []);
  useEffect(() => {
    ensuredLikedPlaylist.current = false;
  }, [library.playlists]);
  useEffect(() => {
    const controller = likeControllerRef.current;
    if (!controller) return;
    if (likedSongIdRef.current !== activeSong.id) {
      likedSongIdRef.current = activeSong.id;
      controller.reset(serverLiked);
    } else {
      controller.syncServerLiked(serverLiked);
    }
  }, [activeSong.id, serverLiked]);
  useEffect(() => {
    const nextKey = `${activeSong.id}\0${activeSong.source_url ?? ""}`;
    if (railSongKeyRef.current !== nextKey) {
      railSongKeyRef.current = nextKey;
      railChordsControllerRef.current?.reset();
    }
  }, [activeSong.id, activeSong.source_url]);
  const versions = activeSong.other_versions ?? activeSong.versions ?? [];
  const resolvedSections = resolveSongSections(activeSong);
  const resolvedSong =
    resolvedSections === activeSong.sections
      ? activeSong
      : { ...activeSong, sections: resolvedSections };
  const direction = songDirection(resolvedSong);
  const sheetReady = !sheetPending || Boolean(resolvedSections.length || activeSong.raw_content);
  const displayedKey = activeSong.tonality ? transposeChord(activeSong.tonality, steps) : undefined;
  const chordStrip = uniqueSongChordEntries(resolvedSong, steps);
  const expandedChordNames = new Set(expandedRailChords.map((entry) => entry.name));
  const keyNotes = displayedKey ? notesInKey(displayedKey) : [];
  const instrument = instrumentForSong(activeSong);
  const tuning = activeSong.tuning || (instrument === "ukulele" ? "Standard" : undefined);
  const songTuningNotes = tuning ? tuningNotes(tuning, instrument) : [];
  const fetchChordShapes = (name: string): Promise<ChordShape[]> => {
    if (!isDemo && !getToken()) return Promise.resolve([]);
    return chordShapeCache.load(
      { chord: name, tuning, instrument },
      () => api.shapes(name, tuning, activeSong.source_url, instrument) as Promise<ChordShape[]>,
    );
  };
  const chordNamesKey = chordStrip.map((entry) => entry.name).join("\0");
  useEffect(() => {
    if (!sheetReady || isDemo || !getToken() || !chordNamesKey) return;
    const chordNames = chordNamesKey.split("\0");
    return prefetchSongChordShapes({
      chords: chordNames,
      embeddedShapes: activeSong.chord_shapes,
      tuning,
      instrument,
      fetchShapes: (name) =>
        api.shapes(name, tuning, activeSong.source_url, instrument) as Promise<ChordShape[]>,
    });
  }, [
    sheetReady,
    chordNamesKey,
    activeSong.chord_shapes,
    activeSong.source_url,
    tuning,
    instrument,
  ]);
  const railChordLookup = (): RailChordLookup => ({
    embeddedFor: (name) => lookupEmbeddedShapes(activeSong.chord_shapes, name),
    fetchShapes: (name) => fetchChordShapes(name),
  });
  const handleTranspose = (nextSteps: number) => {
    if (nextSteps === steps) return;
    setSteps(nextSteps);
    railChordsControllerRef.current?.transpose(nextSteps, railChordLookup());
  };
  const changeLike = () => {
    if (isUnsavedDraft) return;
    const controller = likeControllerRef.current;
    if (!controller) return;
    const targetSong = activeSong;
    void controller.toggle({
      like: async () => {
        const { library: currentLibrary } = latestLikeContext.current;
        if (!ensuredLikedPlaylist.current && !currentLibrary.playlists.some((p) => p.id === "liked")) {
          await api.createPlaylist("Liked Songs", "liked");
          ensuredLikedPlaylist.current = true;
        }
        await api.addSong("liked", targetSong.id, targetSong);
      },
      unlike: async () => {
        const { library: currentLibrary } = latestLikeContext.current;
        const sources = likedSourcesForSong(currentLibrary.playlists, currentLibrary.items, targetSong.id);
        for (const sourceId of sources.length > 0 ? sources : ["liked"])
          await api.removeSong(sourceId, targetSong.id);
      },
      refresh: () => latestLikeContext.current.onRefresh(),
      onError: (message) => latestLikeContext.current.onError(message),
    });
  };
  const chooseShape = (name: string, embedded: ChordShape[]) => {
    const displayName = displayChordName(name);
    const lookupId = ++shapeLookupId.current;
    const resolved = chordShapeCache.resolveImmediate(
      { chord: displayName, tuning, instrument },
      embedded,
    );
    setShape({
      name: displayName,
      data: resolved.shapes,
      index: 0,
      loading: resolved.needsFetch,
    });
    if (!resolved.needsFetch) return;
    void fetchChordShapes(displayName).then(
      (catalog) => {
        if (mountedRef.current && lookupId === shapeLookupId.current) {
          setShape((current) =>
            current
              ? { ...current, data: mergeChordShapes(embedded, catalog), loading: false }
              : current,
          );
        }
      },
      () => {
        if (mountedRef.current && lookupId === shapeLookupId.current) {
          setShape((current) => (current ? { ...current, loading: false } : current));
        }
      },
    );
  };
  const queueHasPrev = queue.history.length > 0;
  const hasNextInQueue = queueHasNext(queue);
  const queueActive = queueHasPrev || hasNextInQueue;
  const canOpenQueue = queue.songs.length > 0 || queue.history.length > 0;
  const handleLyricsSize = (value: number) =>
    onLyricsSize?.(Math.max(READER_SIZE_RANGE.min, Math.min(READER_SIZE_RANGE.max, value)));
  const renderMenuTopContent = (close: () => void) => (
    <>
      <SongFontSizeControl
        lyricsSize={displayPreferences.lyrics}
        lyricsRange={READER_SIZE_RANGE}
        onLyricsSize={handleLyricsSize}
      />
      {canOpenQueue && (
        <button
          type="button"
          className="song-action-queue song-action-open-queue"
          onClick={() => {
            close();
            setQueueOpen(true);
          }}
        >
          Open queue{queue.songs.length > 0 ? ` (${queue.songs.length})` : ""}
        </button>
      )}
    </>
  );
  const renderHero = (className: string) => (
    <div className={className} dir={direction}>
      <SongCover
        id={activeSong.id}
        title={activeSong.title}
        artist={activeSong.artist}
        album={activeSong.album}
        url={activeSong.album_cover_url}
      />
      <div className="song-page-hero-text">
        <h1>{activeSong.title}</h1>
        <button
          type="button"
          className="song-page-artist"
          onClick={() => onArtist(activeSong.artist)}
        >
          {activeSong.artist}
        </button>
      </div>
    </div>
  );
  return (
    <>
      <div
        className={`song-page-layout stage-shell${metronomePanelOpen ? " has-metronome-panel" : ""}`}
        style={{ "--cover-color": coverColor } as CSSProperties}
      >
        <aside className="song-page-rail" role="complementary" aria-label="Song tools">
          <SongHeader
          liked={isUnsavedDraft ? false : liked}
          onToggleLike={changeLike}
          likeDisabled={isUnsavedDraft}
          likeDisabledLabel="Save draft to like"
          draftLabel={draftLabel}
          steps={steps}
          onTranspose={handleTranspose}
          queueControls={queueActive ? (
            <div className="queue-controls" role="group" aria-label="Queue navigation" dir="ltr">
              <button
                type="button"
                aria-label="Previous song"
                title="Previous song"
                disabled={!queueHasPrev}
                onClick={() => onQueueHistory(queue.history.length - 1)}
              >
                <PreviousIcon />
              </button>
              <button
                type="button"
                className="queue-open-button"
                aria-label={`Open queue, ${queue.songs.length} ${queue.songs.length === 1 ? "song" : "songs"}`}
                title="Open queue"
                aria-expanded={queueOpen}
                onClick={() => setQueueOpen(true)}
              >
                <QueueFilledIcon />
              </button>
              <button
                type="button"
                aria-label="Next song"
                title="Next song"
                disabled={!hasNextInQueue}
                onClick={() => onQueueMove(queue.currentIndex + 1)}
              >
                <NextIcon />
              </button>
            </div>
          ) : undefined}
          actions={
            isDraft ? (
              <SongActionsMenu
                song={activeSong}
                playlists={library.playlists}
                refreshLibrary={onRefresh}
                onError={onError}
                addToQueue={onAddToQueue}
                liked={isUnsavedDraft ? false : liked}
                onToggleLike={isUnsavedDraft ? undefined : changeLike}
                disableLibraryActions={isUnsavedDraft}
                disableQueueAction={isUnsavedDraft}
                topContent={renderMenuTopContent}
                onViewArtist={
                  activeSong.artist.trim().toLowerCase() === "original"
                    ? undefined
                    : () => onArtist(activeSong.artist)
                }
                className="song-page-song-menu"
              >
                {(close) =>
                  onEditDraft ? (
                    <button
                      type="button"
                      className="song-action-version"
                      onClick={() => {
                        close();
                        onEditDraft();
                      }}
                    >
                      {isDraftPreview ? "Back to editor" : "Edit draft"}
                    </button>
                  ) : null
                }
              </SongActionsMenu>
            ) : isOwnSong ? (
              <SongActionsMenu
                song={activeSong}
                playlists={library.playlists}
                refreshLibrary={onRefresh}
                onError={onError}
                addToQueue={onAddToQueue}
                liked={liked}
                onToggleLike={changeLike}
                topContent={renderMenuTopContent}
                onViewArtist={
                  activeSong.artist.trim().toLowerCase() === "original"
                    ? undefined
                    : () => onArtist(activeSong.artist)
                }
                className="song-page-song-menu"
              >
                {(close) =>
                  onEditSong ? (
                    <button
                      type="button"
                      className="song-action-edit"
                      onClick={() => {
                        close();
                        onEditSong(activeSong);
                      }}
                    >
                      Edit song
                    </button>
                  ) : null
                }
              </SongActionsMenu>
            ) : (
              <PersonalVersionTools
                song={song}
                originalSong={originalSong}
                viewingOriginal={viewingOriginal}
                setViewingOriginal={setViewingOriginal}
                onSavePersonal={onSavePersonal}
                onRestoreOriginal={onRestoreOriginal}
                onSubmitCorrection={onSubmitCorrection}
                onEditPersonalVersion={onEditPersonalVersion}
                renderMenu={(actions) => (
                  <SongActionsMenu
                    song={activeSong}
                    playlists={library.playlists}
                    refreshLibrary={onRefresh}
                    onError={onError}
                    addToQueue={onAddToQueue}
                    liked={liked}
                    onToggleLike={changeLike}
                    topContent={renderMenuTopContent}
                    onViewArtist={() => onArtist(activeSong.artist)}
                    className="song-page-song-menu"
                  >{(close) => <>
                    {sourceLink && <a className="song-action-source" href={sourceLink.url} target="_blank" rel="noopener noreferrer" onClick={close}>Open in {sourceLink.label} &#8599;</a>}
                    {versions.length > 0 && <><strong>Versions ({versions.length})</strong>
                      {versions.map((version) => <button
                        type="button"
                        className="song-action-version"
                        key={String(version.id)}
                        onClick={() => {
                          close();
                          onSong({
                            id: String(version.id),
                            title: version.song_name || activeSong.title,
                            artist: version.artist_name || activeSong.artist,
                            source_url: version.tab_url,
                            type: version.type,
                            tonality: version.tonality_name,
                            votes: version.votes,
                          });
                        }}
                      >{version.type || "Chords"} · v{version.version || "—"}</button>)}
                    </>}
                    {actions(close)}
                  </>}</SongActionsMenu>
                )}
              />
            )
          }
          activeSong={activeSong}
          displayedKey={displayedKey}
          keyNotes={keyNotes}
          tuning={tuning}
          bpm={bpm}
          showMetronome={showMetronome}
          setShowMetronome={setShowMetronome}
          metronomePresentation={metronomePresentation}
          showKeyNotes={showKeyNotes}
          showTuningNotes={showTuningNotes}
          setShowKeyNotes={setShowKeyNotes}
          setShowTuningNotes={setShowTuningNotes}
          />
          {!railLayout && renderHero("song-page-hero")}
          {showTuningNotes && tuning && (
            <div className="key-notes song-header-key-notes" aria-label={`Notes in ${tuning} tuning`}>
              <small>{tuning}</small>
              <strong>
                {songTuningNotes.length > 0 ? songTuningNotes.join("  ·  ") : "Notes unavailable"}
              </strong>
            </div>
          )}
          {chordStrip.length > 0 && (
            <div className="song-chord-strip" aria-label="Song chords">
              <span>CHORDS</span>
              <div className="song-chord-strip-list">
                {chordStrip.map(({ name, sourceChord }) => {
                  const expanded = railLayout && expandedChordNames.has(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      className={expanded ? "chord-token is-expanded" : "chord-token"}
                      aria-expanded={railLayout ? expanded : undefined}
                      onClick={() => {
                        if (railLayout) {
                          railChordsControllerRef.current?.toggle(
                            name,
                            sourceChord,
                            railChordLookup(),
                          );
                        } else {
                          chooseShape(name, lookupEmbeddedShapes(activeSong.chord_shapes, name));
                        }
                      }}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {railLayout && (
            <RailChordDiagrams
              chords={expandedRailChords}
              onSelectVariant={(name, index) =>
                railChordsControllerRef.current?.selectVariant(name, index)
              }
              onCollapse={(name) => railChordsControllerRef.current?.collapse(name)}
            />
          )}
          <StrummingPatterns
            strummings={activeSong.strummings}
            songBpm={activeSong.bpm}
            songKey={`${activeSong.id}\0${activeSong.source_url ?? ""}\0${viewingOriginal ? "original" : "current"}`}
            stopSignal={strummingStopSignal}
            onPlayStart={() => setMetronomeStopSignal((current) => current + 1)}
          />
          <Metronome
            songId={activeSong.id}
            songBpm={activeSong.bpm}
            bpm={bpm}
            setBpm={setBpm}
            open={showMetronome}
            onClose={() => setShowMetronome(false)}
            presentation={metronomePresentation}
            stopSignal={metronomeStopSignal}
            onPlayStart={() => setStrummingStopSignal((current) => current + 1)}
          />
        </aside>
        <div className="song-page-body">
          {renderHero("song-page-hero song-page-hero--body")}
          {isDraft && (
            <div className="song-page-draft-banner" role="status">
              <div className="song-page-draft-banner-text">
                <span className="meta-badge is-draft">{draftLabel}</span>
                <span>
                  {isUnsavedDraft
                    ? "Unsaved draft · Save in the editor to like or add to playlists."
                    : isDraftPreview
                      ? "Previewing draft · Save in the editor to keep changes."
                      : "Saved draft · Save to library in the editor when ready."}
                </span>
              </div>
              {onEditDraft && (
                <button type="button" className="song-page-draft-action" onClick={onEditDraft}>
                  {isDraftPreview ? "Back to editor" : "Edit draft"}
                </button>
              )}
            </div>
          )}
          <div className="song-page-content-grid">
            <div
              className={`sheet hebrew-font-${songFont} song-font-${songFont}`}
              dir={direction}
              style={
                {
                  "--lyrics-font-size": `${displayPreferences.lyrics}px`,
                  "--chord-font-size": `${displayPreferences.chords}px`,
                  "--chord-lyric-gap": `${displayPreferences.chordGap}px`,
                  "--line-gap": `${displayPreferences.lineGap}px`,
                  "--heading-gap": `${displayPreferences.headingGap}px`,
                  "--section-end-gap": `${displayPreferences.sectionEnd}px`,
                  "--heading-font-size": `${displayPreferences.heading}px`,
                  "--heading-font-family": songFontFamily[headingFont],
                } as CSSProperties
              }
            >
              {sheetReady && resolvedSections.length ? (
                resolvedSections.map((section, index) => {
                  const info = isInfoSection(section, index, resolvedSections);
                  const label = section.name.trim();
                  const linesNode = (
                    <SongLines
                      lines={section.lines}
                      steps={steps}
                      shapes={activeSong.chord_shapes}
                      choose={chooseShape}
                      rtl={direction === "rtl"}
                      songFont={songFont}
                      sourceFont={sourceFontForSong(activeSong)}
                      lyricSize={displayPreferences.lyrics}
                      chordSize={displayPreferences.chords}
                      tuning={activeSong.tuning}
                      instrument={instrument}
                    />
                  );
                  if (info) {
                    return (
                      <SongInfoSection
                        key={`${section.name}-${index}`}
                        resetKey={`${activeSong.id}\0${activeSong.source_url ?? ""}\0${viewingOriginal ? "original" : "current"}`}
                      >
                        {linesNode}
                      </SongInfoSection>
                    );
                  }
                  const directionIndicator = sectionDirectionIndicator(section, direction);
                  return (
                    <section
                      key={`${section.name}-${index}`}
                      className={songSectionClass(section.name)}
                    >
                      {label && (
                        <h3 className="song-section-label">
                          <span>{section.name}</span>
                          {directionIndicator && (
                            <SectionDirectionIndicator direction={directionIndicator} />
                          )}
                        </h3>
                      )}
                      {linesNode}
                    </section>
                  );
                })
              ) : sheetReady ? (
                <RawFallback raw={activeSong.raw_content} />
              ) : (
                <p className="song-sheet-pending" dir="ltr" role="status">Loading chords…</p>
              )}
            </div>
            <button
              type="button"
              className="song-page-artist-card"
              onClick={() => onArtist(activeSong.artist)}
            >
              <ArtistCover
                artist={activeSong.artist}
                url={activeSong.artist_cover_url}
                className="song-page-artist-avatar"
              />
              <span>
                <small>Artist</small>
                <strong>{activeSong.artist}</strong>
              </span>
            </button>
          </div>
          {sheetReady && (!isDraft || canQueryRemote) && <div className="song-page-recommendations">
            {!(isDraft && activeSong.artist.trim().toLowerCase() === "original") && (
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
            )}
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
          </div>}
          {!isUnsavedDraft && (
            <section className="song-page-controls" aria-label="Song actions">
              <div className="song-page-actions">
                <PlaylistPicker
                  trigger={<PlusIcon />}
                  song={activeSong}
                  playlists={library.playlists}
                  onRefresh={onRefresh}
                  onError={onError}
                />
              </div>
            </section>
          )}
          <small className="app-version song-page-mobile-version" aria-label={`Version ${packageInfo.version}`}>
            v{packageInfo.version}
          </small>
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
          addFromHistory={
            onQueueAddFromHistory ??
            ((historyIndex) => {
              const item = queue.history[historyIndex];
              if (item) onAddToQueue(item);
            })
          }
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
