/** Raised when a font cannot be measured without guessing. */
export class FontWidthError extends Error {
  constructor(message) {
    super(message)
    this.name = "FontWidthError"
  }
}
