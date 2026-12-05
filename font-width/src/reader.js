/**
 * Big-endian readers for OpenType tables.
 * Offsets are absolute within the bytes they were given.
 */

import { FontWidthError } from "./errors.js"

export function readU16(data, offset) {
  if (offset < 0 || offset + 2 > data.length) {
    throw new FontWidthError("Font table ended before a 16-bit value")
  }
  return (data[offset] << 8) | data[offset + 1]
}

export function readI16(data, offset) {
  const value = readU16(data, offset)
  return value & 0x8000 ? value - 0x10000 : value
}

export function readU32(data, offset) {
  if (offset < 0 || offset + 4 > data.length) {
    throw new FontWidthError("Font table ended before a 32-bit value")
  }
  return (
    data[offset] * 0x1000000 +
    ((data[offset + 1] << 16) | (data[offset + 2] << 8) | data[offset + 3])
  )
}

export function tagAt(data, offset) {
  if (offset < 0 || offset + 4 > data.length) {
    throw new FontWidthError("Font table ended before a tag")
  }
  return String.fromCharCode(data[offset], data[offset + 1], data[offset + 2], data[offset + 3])
}

/** Byte length of a ValueRecord with this value format. */
export function valueSize(format) {
  let fields = 0
  for (let bit = 0; bit < 8; bit++) if (format & (1 << bit)) fields++
  return fields * 2
}

/** X advance from a ValueRecord. Device and variation deltas are ignored. */
export function readXAdvance(data, offset, format) {
  let cursor = offset
  if (format & 0x1) cursor += 2
  if (format & 0x2) cursor += 2
  if (format & 0x4) return readI16(data, cursor)
  return 0
}
