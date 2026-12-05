/**
 * The font files the reader measures and paints.
 *
 * Roboto Mono is the default English font. Cousine is the default Hebrew
 * font. Assistant, Inter, and Open Sans are the other faces. The bytes used
 * for measurement are the bytes given to the browser. Cousine is installed as
 * two ranges so the Hebrew file does not replace the Latin letters. Assistant
 * is the Regular face, covering Hebrew and Latin in one file.
 */

import { parseFont, type LayoutFont } from "@chords/font-width";
import type { SongFont } from "../hebrewFont";
import robotoUrl from "../../../font-width/fixtures/RobotoMono-Regular.ttf";
import interUrl from "../../../font-width/fixtures/Inter-Regular-latin.ttf";
import openSansUrl from "../../../font-width/fixtures/OpenSans-Regular.ttf";
import cousineHebrewUrl from "../../../font-width/fixtures/Cousine-Hebrew.ttf";
import cousineLatinUrl from "../../../font-width/fixtures/Cousine-Latin.ttf";
import assistantUrl from "../../../font-width/fixtures/Assistant-Regular.ttf";

export type ReaderFonts = {
  robotoMono: LayoutFont;
  inter: LayoutFont;
  openSans: LayoutFont;
  cousine: LayoutFont;
  assistant: LayoutFont;
};

const files = {
  "roboto-mono": { family: "Roboto Mono", url: robotoUrl },
  inter: { family: "Inter", url: interUrl },
  "open-sans": { family: "Open Sans", url: openSansUrl },
};

let loading: Promise<ReaderFonts> | undefined;

/** Loads and parses each reader face once. */
export function loadReaderFonts(): Promise<ReaderFonts> {
  loading ??= load();
  return loading;
}

export function referenceFont(fonts: ReaderFonts, rtl: boolean): LayoutFont {
  return rtl ? fonts.cousine : fonts.robotoMono;
}

export function displayFont(fonts: ReaderFonts, songFont: SongFont): LayoutFont {
  if (songFont === "inter") return fonts.inter;
  if (songFont === "open-sans") return fonts.openSans;
  if (songFont === "assistant") return fonts.assistant;
  if (songFont === "cousine") return fonts.cousine;
  return fonts.robotoMono;
}

async function load(): Promise<ReaderFonts> {
  const [roboto, inter, openSans, cousineHebrew, cousineLatin, assistant] = await Promise.all([
    fontBytes(files["roboto-mono"].url),
    fontBytes(files.inter.url),
    fontBytes(files["open-sans"].url),
    fontBytes(cousineHebrewUrl),
    fontBytes(cousineLatinUrl),
    fontBytes(assistantUrl),
  ]);
  await Promise.all([
    installFace(files["roboto-mono"].family, roboto),
    installFace(files.inter.family, inter),
    installFace(files["open-sans"].family, openSans),
    installFace("Cousine", cousineHebrew, "U+0590-05FF, U+FB1D-FB4F"),
    installFace("Cousine", cousineLatin, "U+0000-00FF"),
    installFace("Assistant", assistant),
  ]);
  return {
    robotoMono: parseFont(roboto),
    inter: parseFont(inter),
    openSans: parseFont(openSans),
    cousine: parseFont(cousineHebrew),
    assistant: parseFont(assistant),
  };
}

async function fontBytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Could not load a reader font");
  return response.arrayBuffer();
}

async function installFace(family: string, bytes: ArrayBuffer, unicodeRange?: string): Promise<void> {
  const face = new FontFace(family, bytes, unicodeRange ? { unicodeRange } : undefined);
  document.fonts.add(await face.load());
}
