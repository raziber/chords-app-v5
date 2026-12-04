/**
 * The font files the reader measures and paints.
 *
 * Roboto Mono is the default for left-to-right songs. Cousine is the default
 * for right-to-left songs. Anchors are saved from those two. Inter and Open
 * Sans are the other faces the reader can project onto. The bytes used for
 * measurement are the bytes given to the browser.
 */

import { parseFont, type LayoutFont } from "@chords/font-width";
import type { SongFont } from "../hebrewFont";
import robotoUrl from "../../../font-width/fixtures/RobotoMono-Regular.ttf";
import interUrl from "../../../font-width/fixtures/Inter-Regular-latin.ttf";
import openSansUrl from "../../../font-width/fixtures/OpenSans-Regular.ttf";
import cousineHebrewUrl from "../../../font-width/fixtures/Cousine-Hebrew.ttf";
import cousineLatinUrl from "../../../font-width/fixtures/Cousine-Latin.ttf";

export type ReaderFonts = {
  robotoMono: LayoutFont;
  inter: LayoutFont;
  openSans: LayoutFont;
  cousine: LayoutFont;
};

const files: Record<Exclude<SongFont, "cousine">, { family: string; url: string }> = {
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

export function displayFont(fonts: ReaderFonts, songFont: SongFont, rtl: boolean): LayoutFont {
  if (songFont === "inter") return fonts.inter;
  if (songFont === "open-sans") return fonts.openSans;
  if (songFont === "cousine") return fonts.cousine;
  if (songFont === "roboto-mono") return fonts.robotoMono;
  return referenceFont(fonts, rtl);
}

async function load(): Promise<ReaderFonts> {
  const [roboto, inter, openSans, cousineHebrew, cousineLatin] = await Promise.all([
    fontBytes(files["roboto-mono"].url),
    fontBytes(files.inter.url),
    fontBytes(files["open-sans"].url),
    fontBytes(cousineHebrewUrl),
    fontBytes(cousineLatinUrl),
  ]);
  await Promise.all([
    installFace(files["roboto-mono"].family, roboto),
    installFace(files.inter.family, inter),
    installFace(files["open-sans"].family, openSans),
    installFace("Cousine", cousineHebrew, "U+0590-05FF, U+FB1D-FB4F"),
    installFace("Cousine", cousineLatin, "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"),
  ]);
  return {
    robotoMono: parseFont(roboto),
    inter: parseFont(inter),
    openSans: parseFont(openSans),
    cousine: parseFont(cousineHebrew),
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
