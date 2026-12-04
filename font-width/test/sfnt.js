/** Build a tiny TrueType font for tests. Offsets are 4-byte aligned. */

export function buildFont({ unitsPerEm = 1000, advances, characters, kern = [] }) {
  const glyphCount = advances.length
  return assemble({
    cmap: cmapTable(characters),
    head: headTable(unitsPerEm),
    hhea: hheaTable(glyphCount),
    hmtx: hmtxTable(advances),
    maxp: maxpTable(glyphCount),
    ...(kern.length ? { kern: kernTable(kern) } : {}),
  })
}

function assemble(tables) {
  const tags = Object.keys(tables).sort()
  let offset = 12 + tags.length * 16
  const records = []
  for (const tag of tags) {
    const data = tables[tag]
    records.push({ tag, data, offset })
    offset += data.length + ((4 - (data.length % 4)) % 4)
  }
  const out = new Uint8Array(offset)
  const view = new DataView(out.buffer)
  view.setUint32(0, 0x00010000)
  view.setUint16(4, tags.length)
  records.forEach((record, index) => {
    const cursor = 12 + index * 16
    for (let byte = 0; byte < 4; byte++) view.setUint8(cursor + byte, record.tag.charCodeAt(byte))
    view.setUint32(cursor + 8, record.offset)
    view.setUint32(cursor + 12, record.data.length)
    out.set(record.data, record.offset)
  })
  return out
}

function headTable(unitsPerEm) {
  const data = new Uint8Array(54)
  const view = new DataView(data.buffer)
  view.setUint32(0, 0x00010000)
  view.setUint32(12, 0x5f0f3cf5)
  view.setUint16(18, unitsPerEm)
  return data
}

function hheaTable(glyphCount) {
  const data = new Uint8Array(36)
  const view = new DataView(data.buffer)
  view.setUint32(0, 0x00010000)
  view.setUint16(34, glyphCount)
  return data
}

function maxpTable(glyphCount) {
  const data = new Uint8Array(32)
  const view = new DataView(data.buffer)
  view.setUint32(0, 0x00010000)
  view.setUint16(4, glyphCount)
  return data
}

function hmtxTable(advances) {
  const data = new Uint8Array(advances.length * 4)
  const view = new DataView(data.buffer)
  advances.forEach((advance, index) => view.setUint16(index * 4, advance))
  return data
}

function cmapTable(characters) {
  const entries = [...characters].sort((a, b) => a.code - b.code)
  const body = new Uint8Array(16 + entries.length * 12)
  const view = new DataView(body.buffer)
  view.setUint16(0, 12)
  view.setUint32(4, body.length)
  view.setUint32(12, entries.length)
  entries.forEach((entry, index) => {
    const cursor = 16 + index * 12
    view.setUint32(cursor, entry.code)
    view.setUint32(cursor + 4, entry.code)
    view.setUint32(cursor + 8, entry.glyph)
  })
  const table = new Uint8Array(12 + body.length)
  const header = new DataView(table.buffer)
  header.setUint16(2, 1)
  header.setUint16(4, 3)
  header.setUint16(6, 10)
  header.setUint32(8, 12)
  table.set(body, 12)
  return table
}

function kernTable(pairs) {
  const length = 14 + pairs.length * 6
  const data = new Uint8Array(4 + length)
  const view = new DataView(data.buffer)
  view.setUint16(2, 1)
  view.setUint16(6, length)
  view.setUint16(8, 0x0001)
  view.setUint16(10, pairs.length)
  pairs.forEach((pair, index) => {
    const cursor = 18 + index * 6
    view.setUint16(cursor, pair.left)
    view.setUint16(cursor + 2, pair.right)
    view.setInt16(cursor + 4, pair.value)
  })
  return data
}
