/**
 * The Latin font files the reader measures and paints.
 *
 * Roboto Mono is the default English font, and the source of the saved
 * chord points. Inter is the other English face. Hebrew sheets do not load
 * these files. The bytes used for measurement are the bytes given to the browser.
 */

import { parseFont, type LayoutFont } from "@chords/font-width";
import type { SongFont } from "../hebrewFont";
import robotoUrl from "../../../font-width/fixtures/RobotoMono-Regular.ttf";
import interUrl from "../../../font-width/fixtures/Inter-Regular-latin.ttf";

export type ReaderFonts = {
  robotoMono: LayoutFont;
  inter: LayoutFont;
};

const files = {
  "roboto-mono": { family: "Roboto Mono", url: robotoUrl },
  inter: { family: "Inter", url: interUrl },
};

let loading: Promise<ReaderFonts> | undefined;

/** Loads and parses each reader face once. */
export function loadReaderFonts(): Promise<ReaderFonts> {
  loading ??= load();
  return loading;
}

export function referenceFont(fonts: ReaderFonts): LayoutFont {
  return fonts.robotoMono;
}

export function displayFont(fonts: ReaderFonts, songFont: SongFont): LayoutFont {
  return songFont === "inter" ? fonts.inter : fonts.robotoMono;
}

async function load(): Promise<ReaderFonts> {
  const [roboto, inter] = await Promise.all([
    fontBytes(files["roboto-mono"].url),
    fontBytes(files.inter.url),
  ]);
  await Promise.all([
    installFace(files["roboto-mono"].family, roboto),
    installFace(files.inter.family, inter),
  ]);
  return { robotoMono: parseFont(roboto), inter: parseFont(inter) };
}

async function fontBytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Could not load a reader font");
  return response.arrayBuffer();
}

async function installFace(family: string, bytes: ArrayBuffer): Promise<void> {
  const face = new FontFace(family, bytes);
  document.fonts.add(await face.load());
}
