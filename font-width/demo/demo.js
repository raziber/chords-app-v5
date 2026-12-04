import { characterStops, chordLyricAnchors, lyricAnchorX, measureText, parseFont, placeChordCenter } from "../src/index.js"
import { songLine } from "./line.js"

const sample = document.querySelector("#sample")
const size = document.querySelector("#size")
const sizeLabel = document.querySelector("#size-label")
const box = document.querySelector("#box")
const ink = document.querySelector("#ink")
const readout = document.querySelector("#readout")
const lyricsInput = document.querySelector("#lyrics")
const chordInput = document.querySelector("#chord")
const lyricSizeInput = document.querySelector("#lyric-size")
const chordSizeInput = document.querySelector("#chord-size")
const lyricSizeLabel = document.querySelector("#lyric-size-label")
const chordSizeLabel = document.querySelector("#chord-size-label")
const sheet = document.querySelector("#sheet")
const centerReadout = document.querySelector("#center-readout")
const lineLead = document.querySelector("#line-lead")
const lineChordSizeInput = document.querySelector("#line-chord-size")
const lineChordSizeLabel = document.querySelector("#line-chord-size-label")
const lineSheet = document.querySelector("#line-sheet")
const lineReadout = document.querySelector("#line-readout")
const lineStructure = document.querySelector("#line-structure")
const holdStart = document.querySelector("#hold-start")
const holdCenter = document.querySelector("#hold-center")

const params = new URLSearchParams(location.search)
if (params.has("text")) sample.value = params.get("text")
if (params.has("size")) size.value = params.get("size")
if (params.has("lyrics")) lyricsInput.value = params.get("lyrics")
if (params.has("chord")) chordInput.value = params.get("chord")
if (params.has("lyricSize")) lyricSizeInput.value = params.get("lyricSize")
if (params.has("chordSize")) chordSizeInput.value = params.get("chordSize")
let centerIndex = params.has("at") ? Number(params.get("at")) : 6
let hold = params.get("hold") === "start" ? "start" : "center"

const bytes = await fetch(new URL("../fixtures/Inter-Regular-latin.ttf", import.meta.url)).then((response) => {
  if (!response.ok) throw new Error("Could not load the test font")
  return response.arrayBuffer()
})
const font = parseFont(bytes)
const face = new FontFace("Measured", bytes, { weight: "400", style: "normal" })
document.fonts.add(await face.load())

sample.addEventListener("input", render)
size.addEventListener("input", render)
lyricsInput.addEventListener("input", renderChord)
chordInput.addEventListener("input", renderChord)
lyricSizeInput.addEventListener("input", renderChord)
chordSizeInput.addEventListener("input", renderChord)
lineChordSizeInput.addEventListener("input", renderSongLine)
holdStart.addEventListener("click", () => setHold("start"))
holdCenter.addEventListener("click", () => setHold("center"))
render()
renderChord()
setHold(hold)
sample.focus()
sample.setSelectionRange(sample.value.length, sample.value.length)

function render() {
  const text = sample.value
  const fontSize = Number(size.value)
  sizeLabel.textContent = `${fontSize}px`
  const units = text.length === 0 ? 0 : measureText(font, text)
  const pixels = (units * fontSize) / font.unitsPerEm
  ink.textContent = text
  ink.style.fontSize = `${fontSize}px`
  box.style.width = `${pixels}px`
  const drawn = ink.getBoundingClientRect().width
  const frame = box.clientWidth
  const delta = drawn - pixels
  const fit = text.length === 0 || Math.abs(delta) < 0.05
  readout.innerHTML = [
    `<strong>${units}</strong> font units`,
    `<strong>${format(pixels)}</strong> px from the font`,
    `glyphs <strong>${format(drawn)}</strong> px`,
    fit ? "the border matches the glyphs" : `off by <strong>${format(delta)}</strong> px`,
  ].join(" · ")
  readout.dataset.frame = String(frame)
  readout.dataset.delta = String(delta)
}

function renderChord() {
  const lyrics = lyricsInput.value
  const chord = chordInput.value
  const lyricSize = Number(lyricSizeInput.value)
  const chordSize = Number(chordSizeInput.value)
  lyricSizeLabel.textContent = `${lyricSize}px`
  chordSizeLabel.textContent = `${chordSize}px`
  const stops = characterStops(font, lyrics)
  if (stops.length === 0) centerIndex = 0
  else if (centerIndex < 0) centerIndex = stops[0].index
  else if (!stops.some((stop) => stop.index <= centerIndex)) centerIndex = stops[0].index
  const placed = placeChordCenter(font, lyrics, chord, centerIndex, { lyricSize, chordSize })
  centerIndex = placed.index
  const lyricScale = lyricSize / font.unitsPerEm
  const left = placed.left * lyricScale
  const center = placed.center * lyricScale
  const chordPixels = (measureText(font, chord) * chordSize) / font.unitsPerEm
  const origin = Math.max(0, -left)
  const lineEnd = (stops.at(-1)?.end ?? 0) * lyricScale
  const lineWidth = Math.max(lineEnd, left + chordPixels, center) + origin
  const gap = 12
  const lyricTop = chordSize + gap

  sheet.style.width = `${Math.ceil(lineWidth + 8)}px`
  sheet.style.height = `${lyricTop + lyricSize + 8}px`
  sheet.replaceChildren()

  const chordName = document.createElement("div")
  chordName.className = "chord-name"
  chordName.textContent = chord
  chordName.style.left = `${left + origin}px`
  chordName.style.top = "0"
  chordName.style.fontSize = `${chordSize}px`
  sheet.append(chordName)

  const lyricLine = document.createElement("div")
  lyricLine.className = "lyric-line"
  lyricLine.textContent = lyrics
  lyricLine.style.left = `${origin}px`
  lyricLine.style.top = `${lyricTop}px`
  lyricLine.style.fontSize = `${lyricSize}px`
  sheet.append(lyricLine)

  for (const stop of stops) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "lyric-char"
    if (stop.index === placed.index) button.classList.add("is-center")
    button.style.left = `${stop.start * lyricScale + origin}px`
    button.style.top = `${lyricTop}px`
    button.style.width = `${Math.max((stop.end - stop.start) * lyricScale, 1)}px`
    button.style.height = `${lyricSize}px`
    button.setAttribute("aria-label", `Place the chord center on ${visible(stop.character)}, character ${stop.index}`)
    button.addEventListener("click", () => {
      centerIndex = stop.index
      renderChord()
    })
    sheet.append(button)
    if (stop.index === placed.index) {
      const shownChar = document.createElement("span")
      shownChar.className = "lyric-center-char"
      shownChar.textContent = stop.character
      shownChar.style.left = `${stop.start * lyricScale + origin}px`
      shownChar.style.top = `${lyricTop}px`
      shownChar.style.width = `${(stop.end - stop.start) * lyricScale}px`
      shownChar.style.height = `${lyricSize}px`
      shownChar.style.fontSize = `${lyricSize}px`
      sheet.append(shownChar)
    }
  }

  const mark = document.createElement("div")
  mark.className = "center-mark"
  mark.style.left = `${center + origin}px`
  mark.style.top = "0"
  mark.style.height = `${lyricTop + lyricSize}px`
  sheet.append(mark)

  const hit = stops.find((stop) => stop.index === placed.index)
  const shown = hit ? `“${visible(hit.character)}”` : "the start of the line"
  const where = hit ? `, character ${placed.index}` : ""
  centerReadout.innerHTML = `The center of <strong>${escapeText(chord || "the chord")}</strong> stays on <strong>${escapeText(shown)}</strong>${where}.`
  centerReadout.dataset.index = String(placed.index)
  centerReadout.dataset.left = String(placed.left)
  centerReadout.dataset.center = String(placed.center)
}

function renderSongLine() {
  const lyricSize = 36
  const chordSize = Number(lineChordSizeInput.value)
  lineChordSizeLabel.textContent = `${chordSize}px`
  const saved = chordLyricAnchors(font, songLine.lyrics, songLine.chords)
  const stops = characterStops(font, songLine.lyrics)
  const scale = lyricSize / font.unitsPerEm
  const drawn = saved.chords.map((chord) => {
    const center = lyricAnchorX(stops, chord.center) * scale
    const start = lyricAnchorX(stops, chord.start) * scale
    const width = (measureText(font, chord.chord) * chordSize) / font.unitsPerEm
    const left = hold === "start" ? start : center - width / 2
    return { chord, center, start, left, width }
  })
  const lineEnd = (stops.at(-1)?.end ?? 0) * scale
  const origin = Math.max(0, ...drawn.map((item) => -item.left), 0)
  const lineWidth = Math.max(lineEnd, ...drawn.map((item) => item.left + item.width)) + origin
  const gap = 10
  const lyricTop = chordSize + gap
  lineSheet.dataset.hold = hold
  lineSheet.style.width = `${Math.ceil(lineWidth + 8)}px`
  lineSheet.style.height = `${lyricTop + lyricSize + 8}px`
  lineSheet.replaceChildren()

  const lyricLine = document.createElement("div")
  lyricLine.className = "lyric-line"
  lyricLine.textContent = songLine.lyrics
  lyricLine.style.left = `${origin}px`
  lyricLine.style.top = `${lyricTop}px`
  lyricLine.style.fontSize = `${lyricSize}px`
  lineSheet.append(lyricLine)

  for (const item of drawn) {
    const name = document.createElement("div")
    name.className = "chord-name"
    name.textContent = item.chord.chord
    name.style.left = `${item.left + origin}px`
    name.style.top = "0"
    name.style.fontSize = `${chordSize}px`
    lineSheet.append(name)

    const centerMark = document.createElement("div")
    centerMark.className = "center-mark"
    centerMark.style.left = `${item.center + origin}px`
    centerMark.style.top = "0"
    centerMark.style.height = `${lyricTop + lyricSize}px`
    lineSheet.append(centerMark)

    const startMark = document.createElement("div")
    startMark.className = "start-mark"
    startMark.style.left = `${item.start + origin}px`
    startMark.style.top = `${lyricTop}px`
    startMark.style.height = `${lyricSize}px`
    lineSheet.append(startMark)
  }

  const held = hold === "start" ? "The left edge stays on the black mark." : "The center stays on the orange mark."
  lineLead.textContent = `${songLine.section} from the bundled demo song “${songLine.title}”. Black is the start. Orange is the center. ${held}`
  lineReadout.replaceChildren(
    ...saved.chords.map((chord) => {
      const item = document.createElement("li")
      item.innerHTML = `<strong>${escapeText(chord.chord)}</strong> starts on ${escapeText(labelFor(songLine.lyrics, chord.start))} · center on ${escapeText(labelFor(songLine.lyrics, chord.center))}`
      return item
    }),
  )
  lineStructure.textContent = JSON.stringify(saved, null, 2)
}

function setHold(value) {
  hold = value
  holdStart.setAttribute("aria-pressed", String(value === "start"))
  holdCenter.setAttribute("aria-pressed", String(value === "center"))
  renderSongLine()
}

function labelFor(lyrics, anchor) {
  if (anchor.index >= lyrics.length) return "past the end"
  const character = lyrics[anchor.index] === " " ? "a space" : `“${lyrics[anchor.index]}”`
  return `${character} (${anchor.index})`
}

function visible(character) {
  if (character === " ") return "space"
  return character
}

function escapeText(value) {
  return value.replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character])
}

function format(value) {
  return (Math.round(value * 1000) / 1000).toString()
}
