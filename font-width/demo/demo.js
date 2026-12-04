import { measureText, parseFont } from "../src/index.js"

const sample = document.querySelector("#sample")
const size = document.querySelector("#size")
const sizeLabel = document.querySelector("#size-label")
const box = document.querySelector("#box")
const ink = document.querySelector("#ink")
const readout = document.querySelector("#readout")

const params = new URLSearchParams(location.search)
if (params.has("text")) sample.value = params.get("text")
if (params.has("size")) size.value = params.get("size")

const bytes = await fetch(new URL("../fixtures/Inter-Regular-latin.ttf", import.meta.url)).then((response) => {
  if (!response.ok) throw new Error("Could not load the test font")
  return response.arrayBuffer()
})
const font = parseFont(bytes)
const face = new FontFace("Measured", bytes, { weight: "400", style: "normal" })
document.fonts.add(await face.load())

sample.addEventListener("input", render)
size.addEventListener("input", render)
render()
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

function format(value) {
  return (Math.round(value * 1000) / 1000).toString()
}
