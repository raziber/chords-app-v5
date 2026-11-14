/** Renders chord and lyric lines with responsive alignment. */
import { useEffect, useRef, useState } from "react";
import { transposeChord } from "../../lib/music";
import { chordDisplayOffsets, embeddedShapesForChord, wrapChordedLine } from "./songPageUtils";
import type { ChordShape, Line } from "../../lib/types";

export function SongLines({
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

export function RawFallback({ raw }: { raw?: string }) {
  return (
    <pre className="raw-content">
      {raw || "This song has not been hydrated yet. Choose another version or try again later."}
    </pre>
  );
}
