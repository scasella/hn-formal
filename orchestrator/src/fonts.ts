/** The typefaces in site/fonts/, as the model is offered them. */
export interface Font {
  family: string;
  file: string;
  /** @font-face descriptors beyond family and src. */
  weight: string;
  style?: "italic";
  stretch?: string;
  kb: number;
  /** What it is good for; the first file of a family carries it. */
  use?: string;
}

export const FONTS: Font[] = [
  { family: "Archivo", file: "archivo.woff2", weight: "100 900", stretch: "62% 125%", kb: 88, use: "grotesque with a width axis (font-stretch 62%-125%): Swiss grids, posters, dense tables, brutalist headings" },
  { family: "Big Shoulders", file: "big-shoulders.woff2", weight: "100 900", kb: 36, use: "tall condensed display: posters, scoreboards, huge numerals; headings only" },
  { family: "Fraunces", file: "fraunces.woff2", weight: "100 900", kb: 36, use: "soft old-style display serif with character: magazine leads, field guides, warm paper" },
  { family: "Newsreader", file: "newsreader.woff2", weight: "200 800", kb: 57, use: "text serif for reading: long comments, preprints, dictionaries, letters" },
  { family: "Newsreader", file: "newsreader-italic.woff2", weight: "200 800", style: "italic", kb: 63 },
  { family: "JetBrains Mono", file: "jetbrains-mono.woff2", weight: "100 800", kb: 39, use: "clear modern monospace: terminals, spreadsheets, dashboards, code" },
  { family: "Courier Prime", file: "courier-prime-400.woff2", weight: "400", kb: 18, use: "typewriter: library cards, screenplays, receipts" },
  { family: "Courier Prime", file: "courier-prime-700.woff2", weight: "700", kb: 19 },
  { family: "VT323", file: "vt323.woff2", weight: "400", kb: 18, use: "CRT terminal bitmap: BBS screens; set it at 20px or more" },
];

/** The @font-face rule for a font, as a stylesheet must write it. */
export function fontFace(f: Font): string {
  return (
    `@font-face { font-family: "${f.family}"; src: url("/hn-formal/fonts/${f.file}") format("woff2"); font-weight: ${f.weight};` +
    `${f.style ? ` font-style: ${f.style};` : ""}${f.stretch ? ` font-stretch: ${f.stretch};` : ""} font-display: swap; }`
  );
}

/** The font section of the instructions. */
export function fontGuide(): string {
  const uses = FONTS.filter((f) => f.use).map((f) => {
    const kb = FONTS.filter((g) => g.family === f.family).map((g) => g.kb);
    return `  - ${f.family} (${kb.join(" + ")} KB): ${f.use}.`;
  });
  return `${uses.join("\n")}\n  Their \`@font-face\` rules; copy the ones you use, exactly:\n\`\`\`css\n${FONTS.map(fontFace).join("\n")}\n\`\`\``;
}
