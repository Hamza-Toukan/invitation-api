type EmbeddingLevels = { levels: Uint8Array; paragraphs: { level: number }[] };
const bidi: {
  getEmbeddingLevels(text: string): EmbeddingLevels;
  getReorderedIndices(text: string, levels: EmbeddingLevels): number[];
  getMirroredCharacter(character: string): string | null;
  getBidiCharTypeName(character: string): string;
} = require('bidi-js')();

// Keep Arabic runs in logical order for fontkit's shaping, while arranging the
// runs from left to right according to the Unicode bidirectional algorithm.
function visualRuns(text: string) {
  const embedding = bidi.getEmbeddingLevels(text);
  const indices = bidi.getReorderedIndices(text, embedding);
  const runs: string[] = [];
  for (let offset = 0; offset < indices.length;) {
    const first = indices[offset];
    const rtl = (embedding.levels[first] & 1) === 1;
    let last = first;
    offset++;
    while (offset < indices.length && indices[offset] === last + (rtl ? -1 : 1) &&
           ((embedding.levels[indices[offset]] & 1) === 1) === rtl) {
      last = indices[offset++];
    }
    const start = Math.min(first, last);
    const end = Math.max(first, last) + 1;
    let run = '';
    for (let i = start; i < end; i++) {
      run += (embedding.levels[i] & 1 ? bidi.getMirroredCharacter(text[i]) : null) ?? text[i];
    }
    // Fontkit shapes a strong RTL run in logical order. A run composed only
    // of punctuation or spaces has no RTL script to infer, so orient it here.
    if (rtl && !Array.from(run).some((character) => ['R', 'AL'].includes(bidi.getBidiCharTypeName(character)))) {
      run = Array.from(run).reverse().join('');
    }
    runs.push(run);
  }
  return { runs, rtl: (embedding.paragraphs[0]?.level ?? 0) === 1 };
}

const textOptions = { features: [], lineBreak: false };

export function reportTextWidth(doc: PDFKit.PDFDocument, text: string) {
  return visualRuns(text).runs.reduce((width, run) => width + doc.widthOfString(run, textOptions), 0);
}

export function drawReportLine(doc: PDFKit.PDFDocument, text: string, x: number, y: number, width: number, align: 'left' | 'right' | 'auto') {
  const { runs, rtl } = visualRuns(text);
  const totalWidth = runs.reduce((sum, run) => sum + doc.widthOfString(run, textOptions), 0);
  let left = x + ((align === 'right' || (align === 'auto' && rtl)) ? width - totalWidth : 0);
  for (const run of runs) {
    doc.text(run, left, y, textOptions);
    left += doc.widthOfString(run, textOptions);
  }
}

export function wrapReportText(doc: PDFKit.PDFDocument, text: string, width: number): string[] {
  const lines: string[] = [];
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (reportTextWidth(doc, next) <= width) {
        line = next;
        continue;
      }
      if (line) {
        lines.push(line);
        line = '';
      }
      for (const { segment } of segmenter.segment(word)) {
        if (line && reportTextWidth(doc, line + segment) > width) {
          lines.push(line);
          line = '';
        }
        line += segment;
      }
    }
    lines.push(line);
  }
  return lines;
}
