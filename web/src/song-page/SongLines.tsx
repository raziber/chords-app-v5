/** Renders chord and lyric lines with responsive alignment. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SongFont } from "../hebrewFont";
import { displayChordName } from "../music";
import { layoutChordRows, saveChordAnchors, type LayoutFont, type SavedChord } from "./chordLayout";
import { displayFont, loadReaderFonts, type ReaderFonts } from "./layoutFonts";
import { chordDisplayOffsets, embeddedShapesForChord, wrapChordedLine } from "./songPageUtils";
import { TabStaff } from "./TabStaff";
import { prepareReaderLines } from "./tabParse";
import type { ChordShape, Instrument, Line } from "../types";

/**
 * Width handed to the measured wrap. Painted glyphs can run a little wider
 * than the font metrics, so rows wrap with a small reserve instead of
 * filling the box exactly and clipping at the edge.
 */
export function readerLayoutWidth(containerWidth: number): number {
  return Math.max(1, Math.floor(containerWidth * 0.98) - 2);
}

export function SongLines({
  lines,
  steps,
  shapes,
  choose,
  rtl,
  songFont,
  sourceFont,
  lyricSize,
  chordSize,
  tuning,
  instrument,
}: {
  lines: Line[];
  steps: number;
  shapes?: Record<string, ChordShape[]>;
  choose: (name: string, data: ChordShape[]) => void;
  rtl: boolean;
  songFont: SongFont;
  sourceFont: SongFont;
  lyricSize: number;
  chordSize: number;
  tuning?: string;
  instrument?: Instrument;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(48);
  const [width, setWidth] = useState(0);
  const [fonts, setFonts] = useState<ReaderFonts>();
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const next = element.clientWidth;
      const fontSize = Number.parseFloat(getComputedStyle(element).fontSize) || lyricSize;
      setWidth(readerLayoutWidth(next));
      setColumns(Math.max(1, Math.floor(readerLayoutWidth(next) / (fontSize * 0.61))));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [lyricSize]);
  useEffect(() => {
    let live = true;
    loadReaderFonts().then(loaded => { if (live) setFonts(loaded); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  const prepared = useMemo(() => prepareReaderLines(lines), [lines]);
  const saved = useMemo(() => fonts ? saveLineAnchors(prepared, displayFont(fonts, sourceFont), rtl) : undefined, [fonts, prepared, rtl, sourceFont]);
  const measured = fonts ? displayFont(fonts, songFont) : undefined;
  const rendered: import("react").ReactNode[] = [];
  for (let index = 0; index < prepared.length; index += 1) {
    const line = prepared[index];
    // Blank chart lines are not drawn. The line gap is the space between the lines that remain.
    if (line.type === "empty" || (line.type === "lyrics" && !(line.text ?? "").trim())) continue;
    if (line.type === "chords" && prepared[index + 1]?.type === "lyrics" && (prepared[index + 1].text ?? "").trim()) {
      const anchors = saved?.get(index);
      rendered.push(
        measured && anchors && width > 0 ? (
          <MeasuredChordedLine
            key={index}
            lyrics={prepared[index + 1].text ?? ""}
            chords={anchors}
            font={measured}
            sourceFont={displayFont(fonts!, sourceFont)}
            steps={steps}
            shapes={shapes}
            choose={choose}
            rtl={rtl}
            lyricSize={lyricSize}
            chordSize={chordSize}
            width={width}
            showText
          />
        ) : (
          <ChordedLine
            key={index}
            line={line}
            lyrics={prepared[index + 1].text ?? ""}
            columns={columns}
            steps={steps}
            shapes={shapes}
            choose={choose}
            rtl={rtl}
          />
        ),
      );
      index += 1;
    } else
      rendered.push(
        measured && saved?.get(index) && width > 0 && line.type === "chords" ? (
          <MeasuredChordedLine
            key={index}
            lyrics=""
            chords={saved.get(index) ?? []}
            font={measured}
            sourceFont={displayFont(fonts!, sourceFont)}
            steps={steps}
            shapes={shapes}
            choose={choose}
            rtl={rtl}
            lyricSize={lyricSize}
            chordSize={chordSize}
            width={width}
            showText={false}
          />
        ) : (
          <SongLine
            key={index}
            line={line}
            steps={steps}
            shapes={shapes}
            choose={choose}
            rtl={rtl}
            lyricSize={lyricSize}
            chordSize={chordSize}
            tuning={tuning}
            instrument={instrument}
          />
        ),
      );
  }
  return (
    <div className="song-lines" ref={container}>
      {rendered}
    </div>
  );
}

function saveLineAnchors(lines: Line[], font: LayoutFont, rtl: boolean): Map<number, SavedChord[]> {
  const saved = new Map<number, SavedChord[]>();
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.type !== "chords") continue;
    const lyrics = lines[index + 1]?.type === "lyrics" ? lines[index + 1].text ?? "" : "";
    saved.set(index, saveChordAnchors(font, lyrics, line.chords ?? [], rtl));
  }
  return saved;
}

function MeasuredChordedLine({
  lyrics,
  chords,
  font,
  sourceFont,
  steps,
  shapes,
  choose,
  rtl,
  lyricSize,
  chordSize,
  width,
  showText,
}: {
  lyrics: string;
  chords: SavedChord[];
  font: LayoutFont;
  sourceFont: LayoutFont;
  steps: number;
  shapes?: Record<string, ChordShape[]>;
  choose: (name: string, data: ChordShape[]) => void;
  rtl: boolean;
  lyricSize: number;
  chordSize: number;
  width: number;
  showText: boolean;
}) {
  const names = chords.map(chord => displayChordName(chord.chord, steps));
  const fitted = layoutChordRows(font, lyrics, chords, names, lyricSize, chordSize, rtl, width, showText, lyrics ? font : sourceFont);
  const wide = fitted.some(row => row.gaps.length > 0 || row.contentWidth > width + 1);
  const overhang = rtl ? 0 : Math.max(0, ...fitted.flatMap(row => row.chords.map(chord => -chord.left)), 0);
  const rows = overhang > 0
    ? layoutChordRows(font, lyrics, chords, names, lyricSize, chordSize, rtl, Math.max(1, width - overhang), showText, lyrics ? font : sourceFont)
    : fitted;
  return (
    <div className={wide ? "chorded-line measured-chords has-wide-row" : "chorded-line measured-chords"}>
      {rows.map((row, index) => {
        const shift = rtl ? 0 : Math.max(0, ...row.chords.map(chord => -chord.left), 0);
        const box = rtl ? row.box : undefined;
        const opened = row.gaps.length > 0;
        const content = !rtl && opened ? row.contentWidth + shift : undefined;
        return (
          <div
            key={index}
            className={opened ? "measured-row has-chord-gap" : "measured-row"}
            style={rtl ? { width: box, minWidth: box } : { width: "100%", minWidth: 0 }}
          >
            <div className="chords" style={content ? { width: content } : undefined}>
              {row.chords.map((chord, chordIndex) => (
                <button
                  key={chordIndex}
                  dir="ltr"
                  style={{ left: `${chord.left + shift}px` }}
                  onClick={() => choose(chord.name, embeddedShapesForChord(shapes, chord.chord, steps))}
                >
                  {chord.name}
                </button>
              ))}
            </div>
            {row.showText && row.lyrics.trim() ? (
              <pre style={{ ...(shift ? { transform: `translateX(${shift}px)` } : {}), ...(content ? { width: content - shift } : {}) }}>
                {lyricWithGaps(row.lyrics, row.gaps)}
              </pre>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function lyricWithGaps(text: string, gaps: { index: number; width: number }[]): ReactNode {
  if (!gaps.length) return text;
  const parts: ReactNode[] = [];
  let cursor = 0;
  gaps.forEach((gap, index) => {
    parts.push(text.slice(cursor, gap.index));
    parts.push(<span key={index} className="chord-gap" style={{ width: gap.width }} />);
    cursor = gap.index;
  });
  parts.push(text.slice(cursor));
  return parts;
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
  const names = chords.map((chord) => displayChordName(chord.chord, steps));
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
          {row.lyrics.trim() ? <pre>{row.lyrics}</pre> : null}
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
  lyricSize,
  chordSize,
  tuning,
  instrument,
}: {
  line: Line;
  steps: number;
  shapes?: Record<string, ChordShape[]>;
  choose: (name: string, data: ChordShape[]) => void;
  rtl: boolean;
  lyricSize: number;
  chordSize: number;
  tuning?: string;
  instrument?: Instrument;
}) {
  if (line.type === "empty" || (line.type === "lyrics" && !(line.text ?? "").trim())) return null;
  if (line.type === "tab")
    return <TabStaff line={line} steps={steps} shapes={shapes} choose={choose} lyricSize={lyricSize} chordSize={chordSize} tuning={tuning} instrument={instrument} />;
  if (line.type === "lyrics") return <pre>{line.text}</pre>;
  const chords = line.chords ?? [];
  const names = chords.map((chord) => displayChordName(chord.chord, steps));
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

export function RawFallback({ raw }: { raw?: string }) {
  return (
    <pre className="raw-content">
      {raw || "This song has not been hydrated yet. Choose another version or try again later."}
    </pre>
  );
}
