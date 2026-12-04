import { characterStops, chordCenterIndex, measureText, parseFont } from "../src/index.js"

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

const params = new URLSearchParams(location.search)
if (params.has("text")) sample.value = params.get("text")
if (params.has("size")) size.value = params.get("size")
if (params.has("lyrics")) lyricsInput.value = params.get("lyrics")
if (params.has("chord")) chordInput.value = params.get("chord")
if (params.has("lyricSize")) lyricSizeInput.value = params.get("lyricSize")
if (params.has("chordSize")) chordSizeInput.value = params.get("chordSize")
let chordStart = params.has("at") ? Number(params.get("at")) : 0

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
render()
renderChord()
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
  if (chordStart > lyrics.length) chordStart = lyrics.length
  if (chordStart < 0) chordStart = 0
  const stops = characterStops(font, lyrics)
  const index = chordCenterIndex(font, lyrics, chord, chordStart, { lyricSize, chordSize })
  const lyricScale = lyricSize / font.unitsPerEm
  const anchor = stops.find((stop) => stop.index === chordStart)
  const leftUnits = chordStart >= lyrics.length ? (stops.at(-1)?.end ?? 0) : (anchor?.start ?? 0)
  const left = leftUnits * lyricScale
  const chordPixels = (measureText(font, chord) * chordSize) / font.unitsPerEm
  const center = left + chordPixels / 2
  const lineWidth = Math.max((stops.at(-1)?.end ?? 0) * lyricScale, left + chordPixels, center)
  const gap = 12
  const lyricTop = chordSize + gap

  sheet.style.width = `${Math.ceil(lineWidth + 8)}px`
  sheet.style.height = `${lyricTop + lyricSize + 8}px`
  sheet.replaceChildren()

  const chordName = document.createElement("div")
  chordName.className = "chord-name"
  chordName.textContent = chord
  chordName.style.left = `${left}px`
  chordName.style.top = "0"
  chordName.style.fontSize = `${chordSize}px`
  sheet.append(chordName)

  const lyricLine = document.createElement("div")
  lyricLine.className = "lyric-line"
  lyricLine.textContent = lyrics
  lyricLine.style.top = `${lyricTop}px`
  lyricLine.style.fontSize = `${lyricSize}px`
  sheet.append(lyricLine)

  for (const stop of stops) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "lyric-char"
    if (stop.index === chordStart) button.classList.add("is-start")
    if (stop.index === index) button.classList.add("is-center")
    button.style.left = `${stop.start * lyricScale}px`
    button.style.top = `${lyricTop}px`
    button.style.width = `${Math.max((stop.end - stop.start) * lyricScale, 1)}px`
    button.style.height = `${lyricSize}px`
    button.setAttribute("aria-label", `Start the chord at ${visible(stop.character)}, character ${stop.index}`)
    button.addEventListener("click", () => {
      chordStart = stop.index
      renderChord()
    })
    sheet.append(button)
    if (stop.index === index) {
      const shownChar = document.createElement("span")
      shownChar.className = "lyric-center-char"
      shownChar.textContent = stop.character
      shownChar.style.left = `${stop.start * lyricScale}px`
      shownChar.style.top = `${lyricTop}px`
      shownChar.style.width = `${(stop.end - stop.start) * lyricScale}px`
      shownChar.style.height = `${lyricSize}px`
      shownChar.style.fontSize = `${lyricSize}px`
      sheet.append(shownChar)
    }
  }

  const mark = document.createElement("div")
  mark.className = "center-mark"
  mark.style.left = `${center}px`
  mark.style.top = "0"
  mark.style.height = `${lyricTop + lyricSize}px`
  sheet.append(mark)

  const hit = stops.find((stop) => stop.index === index)
  const shown = hit ? `“${visible(hit.character)}”` : "past the end of the line"
  const where = hit ? `, character ${index}` : ""
  centerReadout.innerHTML = `The center of <strong>${escapeText(chord || "the chord")}</strong> is over <strong>${escapeText(shown)}</strong>${where}.`
  centerReadout.dataset.index = String(index)
  centerReadout.dataset.start = String(chordStart)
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
