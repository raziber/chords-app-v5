/**
 * OpenType Coverage and ClassDef tables.
 * Coverage.get(glyphId) returns the coverage index, or -1.
 * Class definitions return 0 for glyphs that are not assigned a class.
 */

import { FontWidthError } from "./errors.js"
import { readU16 } from "./reader.js"

export function readCoverage(data, offset) {
  if (!offset) return { get: () => -1 }
  const format = readU16(data, offset)
  if (format === 1) {
    const count = readU16(data, offset + 2)
    const map = new Map()
    for (let index = 0; index < count; index++) {
      map.set(readU16(data, offset + 4 + index * 2), index)
    }
    return { get: (glyphId) => (map.has(glyphId) ? map.get(glyphId) : -1) }
  }
  if (format === 2) {
    const count = readU16(data, offset + 2)
    const ranges = []
    let cursor = offset + 4
    for (let index = 0; index < count; index++) {
      ranges.push({
        start: readU16(data, cursor),
        end: readU16(data, cursor + 2),
        index: readU16(data, cursor + 4),
      })
      cursor += 6
    }
    return {
      get(glyphId) {
        let low = 0
        let high = ranges.length - 1
        while (low <= high) {
          const mid = (low + high) >> 1
          const range = ranges[mid]
          if (glyphId < range.start) high = mid - 1
          else if (glyphId > range.end) low = mid + 1
          else return range.index + (glyphId - range.start)
        }
        return -1
      },
    }
  }
  throw new FontWidthError(`Unsupported coverage format ${format}`)
}

/** Glyph ids in coverage-index order. */
export function coverageGlyphs(data, offset) {
  if (!offset) return []
  const format = readU16(data, offset)
  if (format === 1) {
    const count = readU16(data, offset + 2)
    const glyphs = []
    for (let index = 0; index < count; index++) glyphs.push(readU16(data, offset + 4 + index * 2))
    return glyphs
  }
  if (format === 2) {
    const count = readU16(data, offset + 2)
    const ranges = []
    let cursor = offset + 4
    for (let index = 0; index < count; index++) {
      ranges.push({
        start: readU16(data, cursor),
        end: readU16(data, cursor + 2),
        index: readU16(data, cursor + 4),
      })
      cursor += 6
    }
    ranges.sort((a, b) => a.index - b.index)
    const glyphs = []
    for (const range of ranges) {
      for (let glyphId = range.start; glyphId <= range.end; glyphId++) glyphs.push(glyphId)
    }
    return glyphs
  }
  throw new FontWidthError(`Unsupported coverage format ${format}`)
}

export function readClassDef(data, offset) {
  if (!offset) return () => 0
  const format = readU16(data, offset)
  if (format === 1) {
    const start = readU16(data, offset + 2)
    const count = readU16(data, offset + 4)
    const values = new Uint16Array(count)
    for (let index = 0; index < count; index++) values[index] = readU16(data, offset + 6 + index * 2)
    return (glyphId) => {
      const index = glyphId - start
      return index >= 0 && index < count ? values[index] : 0
    }
  }
  if (format === 2) {
    const count = readU16(data, offset + 2)
    const ranges = []
    let cursor = offset + 4
    for (let index = 0; index < count; index++) {
      ranges.push({
        start: readU16(data, cursor),
        end: readU16(data, cursor + 2),
        klass: readU16(data, cursor + 4),
      })
      cursor += 6
    }
    return (glyphId) => {
      let low = 0
      let high = ranges.length - 1
      while (low <= high) {
        const mid = (low + high) >> 1
        const range = ranges[mid]
        if (glyphId < range.start) high = mid - 1
        else if (glyphId > range.end) low = mid + 1
        else return range.klass
      }
      return 0
    }
  }
  throw new FontWidthError(`Unsupported class definition format ${format}`)
}
