/**
 * Interactive page for one lyric line.
 * Blue boxes are lyric words. Red boxes are chords. Widths come from the font
 * file, and each chord center is saved on a lyric letter.
 */

import { characterStops, measureText, parseFont, type ParsedFont } from '@chords/font-width';
import interUrl from '../../../font-width/fixtures/Inter-Regular-latin.ttf';
import openSansUrl from '../../../font-width/fixtures/OpenSans-Regular.ttf';
import robotoUrl from '../../../font-width/fixtures/RobotoMono-Regular.ttf';
import { buildGroups, placeGroups, sampleLine, type LineChord, type LineMeasure, type LayoutGroup } from './layout';

type SongFont = { family: string; label: string; url: string; parsed: ParsedFont };

const fonts: { family: string; label: string; url: string }[] = [
  { family: 'Layout Inter', label: 'Inter', url: interUrl },
  { family: 'Layout Roboto Mono', label: 'Roboto Mono', url: robotoUrl },
  { family: 'Layout Open Sans', label: 'Open Sans', url: openSansUrl },
];

const container = document.querySelector<HTMLElement>('#render-container')!;
const editor = document.querySelector<HTMLElement>('#editor-panel')!;
const selectedIdText = document.querySelector<HTMLElement>('#selected-id-text')!;
const chordNameInput = document.querySelector<HTMLInputElement>('#chord-name-input')!;
const letterInput = document.querySelector<HTMLInputElement>('#letter-input')!;
const letterChar = document.querySelector<HTMLElement>('#letter-char')!;
const blueWidthInput = document.querySelector<HTMLInputElement>('#blue-width-input')!;
const redWidthInput = document.querySelector<HTMLInputElement>('#red-width-input')!;
const beforeButton = document.querySelector<HTMLButtonElement>('#before-btn')!;
const removeButton = document.querySelector<HTMLButtonElement>('#remove-btn')!;
const closeButton = document.querySelector<HTMLButtonElement>('#deselect-btn')!;
const fontSelect = document.querySelector<HTMLSelectElement>('#font-select')!;
const zoomSlider = document.querySelector<HTMLInputElement>('#zoom-slider')!;
const zoomValue = document.querySelector<HTMLElement>('#zoom-value')!;
const lyricSizeInput = document.querySelector<HTMLInputElement>('#lyric-size-input')!;
const chordSizeInput = document.querySelector<HTMLInputElement>('#chord-size-input')!;
const lyricsInput = document.querySelector<HTMLInputElement>('#lyrics-input')!;
const resetButton = document.querySelector<HTMLButtonElement>('#reset-btn')!;
const addButton = document.querySelector<HTMLButtonElement>('#add-chord-btn')!;

const loaded = new Map<string, SongFont>();
let activeFamily = fonts[0].family;
let lyrics = '';
let chords: LineChord[] = [];
let zoom = 1;
let selectedId: number | null = null;

fontSelect.innerHTML = fonts.map((font) => `<option value="${font.family}">${font.label}</option>`).join('');

function positive(input: HTMLInputElement, fallback: number): number {
  const value = Number(input.value);
  return value > 0 ? value : fallback;
}

function measureOf(font: ParsedFont): LineMeasure {
  return {
    unitsPerEm: font.unitsPerEm,
    width: (text) => measureText(font, text),
    stops: (text) => characterStops(font, text),
  };
}

function selectedChord(): LineChord | undefined {
  return chords.find((chord) => chord.id === selectedId);
}

function render() {
  const font = loaded.get(activeFamily);
  const lyricSize = positive(lyricSizeInput, 20);
  const chordSize = positive(chordSizeInput, 16);
  container.style.setProperty('--song-font', `"${activeFamily}"`);
  if (!font || container.clientWidth === 0) return;

  const groups = buildGroups(lyrics, chords, measureOf(font.parsed), lyricSize, chordSize);
  const { placed, height } = placeGroups(groups, container.clientWidth, zoom, {
    blueHeight: lyricSize * 1.35,
    redHeight: Math.max(chordSize * 1.25, 14),
    verticalSpacing: 3,
    rowMargin: 8,
    chordGap: 4,
  });
  const byId = new Map(groups.map((group) => [group.id, group]));
  container.style.height = `${Math.max(height, 150)}px`;
  container.replaceChildren(...draw(placed, lyricSize, chordSize));
  syncEditor(byId.get(selectedId ?? NaN));
}

type DrawnPiece = { id: number; from: number; to: number };

function draw(
  placed: ReturnType<typeof placeGroups>['placed'],
  lyricSize: number,
  chordSize: number,
): HTMLElement[] {
  const blues: HTMLElement[] = [];
  const reds: HTMLElement[] = [];
  const redHeight = Math.max(chordSize * 1.25, 14) * zoom;
  let run: { x: number; y: number; width: number; text: string; pieces: DrawnPiece[] } | null = null;

  const closeRun = () => {
    if (!run) return;
    const blue = document.createElement('div');
    const selected = run.pieces.some((piece) => piece.id === selectedId);
    blue.className = `box blue-box${selected ? ' selected' : ''}`;
    blue.dataset.kind = 'lyric';
    blue.dataset.pieces = JSON.stringify(run.pieces);
    blue.textContent = run.text;
    blue.style.left = `${run.x}px`;
    blue.style.top = `${run.y + redHeight + 3 * zoom}px`;
    blue.style.width = `${run.width}px`;
    blue.style.height = `${lyricSize * 1.35 * zoom}px`;
    blue.style.fontSize = `${lyricSize * zoom}px`;
    blues.push(blue);
    run = null;
  };

  placed.forEach((group, index) => {
    const previous = placed[index - 1];
    const flush = run
      && previous
      && group.showBlue
      && group.wordId != null
      && group.wordId === previous.wordId
      && group.y === previous.y
      && Math.abs(group.x - (previous.x + previous.blueWidth)) < 0.5;
    if (group.showBlue && flush && run) {
      run.width = group.x + group.blueWidth - run.x;
      run.text += group.text;
      run.pieces.push({ id: group.id, from: group.x - run.x, to: group.x + group.blueWidth - run.x });
    } else if (group.showBlue) {
      closeRun();
      run = {
        x: group.x,
        y: group.y,
        width: group.blueWidth,
        text: group.text,
        pieces: [{ id: group.id, from: 0, to: group.blueWidth }],
      };
    } else {
      closeRun();
    }
    if (group.red) {
      const red = document.createElement('div');
      red.className = `box red-box${group.id === selectedId ? ' selected' : ''}`;
      red.dataset.id = String(group.id);
      red.dataset.kind = 'chord';
      red.textContent = group.red.name;
      red.style.left = `${group.redX}px`;
      red.style.top = `${group.y}px`;
      red.style.width = `${group.red.width}px`;
      red.style.height = `${redHeight}px`;
      red.style.fontSize = `${chordSize * zoom}px`;
      reds.push(red);
    }
  });
  closeRun();
  return [...blues, ...reds];
}

function syncEditor(group: LayoutGroup | undefined) {
  const chord = selectedChord();
  editor.classList.toggle('visible', group != null);
  if (!group) return;
  selectedIdText.textContent = chord ? chord.name : group.text || 'lyric';
  if (document.activeElement !== chordNameInput) chordNameInput.value = chord?.name ?? '';
  if (document.activeElement !== letterInput) {
    letterInput.value = chord?.anchor ? String(chord.anchor.index) : '';
  }
  chordNameInput.disabled = !chord;
  letterInput.disabled = !chord;
  beforeButton.disabled = !chord;
  removeButton.disabled = !chord;
  const letter = chord?.anchor && lyrics[chord.anchor.index];
  letterChar.textContent = letter || (chord?.anchor ? '' : 'before');
  letterInput.title = letter ? `Center sits on “${letter}”` : 'No letter: the chord sits before the lyric';
  const blue = [...container.querySelectorAll<HTMLElement>('.blue-box')].find((box) => {
    const pieces = JSON.parse(box.dataset.pieces || '[]') as DrawnPiece[];
    return pieces.some((piece) => piece.id === group.id);
  });
  const red = container.querySelector<HTMLElement>(`.red-box[data-id="${group.id}"]`);
  blueWidthInput.value = blue ? (parseFloat(blue.style.width) / zoom).toFixed(1) : '';
  redWidthInput.value = red ? (parseFloat(red.style.width) / zoom).toFixed(1) : '';
}

function select(id: number) {
  selectedId = id;
  render();
}

container.addEventListener('click', (event) => {
  const box = (event.target as HTMLElement).closest<HTMLElement>('.box');
  if (!box) return;
  if (box.dataset.pieces) {
    const pieces = JSON.parse(box.dataset.pieces) as DrawnPiece[];
    const localX = event.clientX - box.getBoundingClientRect().left;
    const piece = pieces.find((item) => localX >= item.from && localX < item.to) ?? pieces[pieces.length - 1];
    if (piece) select(piece.id);
    return;
  }
  if (box.dataset.id) select(Number(box.dataset.id));
});

chordNameInput.addEventListener('input', () => {
  const chord = selectedChord();
  if (!chord) return;
  chord.name = chordNameInput.value;
  render();
});

letterInput.addEventListener('input', () => {
  const chord = selectedChord();
  if (!chord) return;
  if (letterInput.value.trim() === '') {
    chord.anchor = null;
  } else {
    const index = Number(letterInput.value);
    if (Number.isInteger(index)) chord.anchor = { index, offset: 0.5 };
  }
  render();
});

beforeButton.addEventListener('click', () => {
  const chord = selectedChord();
  if (!chord) return;
  chord.anchor = null;
  render();
});

removeButton.addEventListener('click', () => {
  chords = chords.filter((chord) => chord.id !== selectedId);
  selectedId = null;
  render();
});

closeButton.addEventListener('click', () => {
  selectedId = null;
  render();
});

fontSelect.addEventListener('change', () => {
  activeFamily = fontSelect.value;
  render();
});

zoomSlider.addEventListener('input', () => {
  zoom = Number(zoomSlider.value) || 1;
  zoomValue.textContent = `${Math.round(zoom * 100)}%`;
  render();
});

lyricSizeInput.addEventListener('input', () => render());
chordSizeInput.addEventListener('input', () => render());

lyricsInput.addEventListener('input', () => {
  lyrics = lyricsInput.value;
  render();
});

resetButton.addEventListener('click', () => {
  const sample = sampleLine();
  lyrics = sample.lyrics;
  chords = sample.chords;
  lyricsInput.value = lyrics;
  selectedId = null;
  render();
});

addButton.addEventListener('click', () => {
  const id = chords.reduce((max, chord) => Math.max(max, chord.id), 0) + 1;
  const anchor = lyrics.length > 0 ? { index: 0, offset: 0.5 } : null;
  chords = [...chords, { id, name: 'C', anchor }];
  selectedId = id;
  render();
});

new ResizeObserver(() => render()).observe(container);

const sample = sampleLine();
lyrics = sample.lyrics;
chords = sample.chords;
lyricsInput.value = lyrics;

Promise.all(fonts.map(async (font) => {
  const bytes = await fetch(font.url).then((response) => response.arrayBuffer());
  const face = new FontFace(font.family, bytes);
  await face.load();
  document.fonts.add(face);
  loaded.set(font.family, { ...font, parsed: parseFont(bytes) });
})).then(() => render());
