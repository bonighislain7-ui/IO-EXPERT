import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {DocumentFileFormat} from '../types/domain';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_UPLOAD_SIZE_BYTES = 15 * 1024 * 1024; // 15 Mo
export const MAX_OCR_SIZE_BYTES = 6 * 1024 * 1024; // 6 Mo pour l’OCR serveur

export interface ExtractedPage {
  page_label: string;
  text: string;
}

export interface ParsedDocumentResult {
  file_format: DocumentFileFormat;
  page_count: number;
  pages: ExtractedPage[];
  chunks: {page_label: string; content: string}[];
  needsOcr: boolean;
  totalChars: number;
  suggestedSummary: string;
}

function detectFormat(file: File): DocumentFileFormat {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (
    lower.endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (lower.endsWith('.md')) return 'md';
  if (lower.endsWith('.txt') || file.type.startsWith('text/')) return 'txt';
  if (lower.endsWith('.doc')) {
    throw new Error(
      'Le format binaire ancien (.doc) n’est pas pris en charge directement. Enregistrez le fichier en .docx ou .pdf puis importez-le.'
    );
  }
  throw new Error('Format non pris en charge. Importez un fichier PDF (.pdf), Word (.docx), TXT ou Markdown (.md).');
}

function normalizeWhitespace(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function chunkExtractedPages(
  pages: ExtractedPage[],
  targetChars = 1100,
  overlapChars = 180
): {page_label: string; content: string}[] {
  const chunks: {page_label: string; content: string}[] = [];

  for (const page of pages) {
    const clean = normalizeWhitespace(page.text);
    if (!clean) continue;

    if (clean.length <= targetChars) {
      chunks.push({page_label: page.page_label, content: clean});
      continue;
    }

    const paragraphs = clean.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    let buffer = '';

    const pushBuffer = () => {
      const trimmed = buffer.trim();
      if (trimmed.length >= 20) {
        chunks.push({page_label: page.page_label, content: trimmed});
      }
    };

    for (const para of paragraphs) {
      if (para.length > targetChars) {
        if (buffer.trim()) {
          pushBuffer();
          buffer = '';
        }
        let start = 0;
        while (start < para.length) {
          const end = Math.min(para.length, start + targetChars);
          let sliceEnd = end;
          if (end < para.length) {
            const lastSpace = para.lastIndexOf(' ', end);
            if (lastSpace > start + Math.floor(targetChars * 0.5)) sliceEnd = lastSpace;
          }
          const segment = para.slice(start, sliceEnd).trim();
          if (segment.length >= 20) {
            chunks.push({page_label: page.page_label, content: segment});
          }
          if (sliceEnd >= para.length) break;
          start = Math.max(sliceEnd - overlapChars, start + 1);
        }
        continue;
      }

      if (buffer.length + para.length + 2 > targetChars) {
        pushBuffer();
        const tail = buffer.trim().slice(-overlapChars);
        buffer = tail ? `${tail}\n\n${para}` : para;
      } else {
        buffer = buffer ? `${buffer}\n\n${para}` : para;
      }
    }

    if (buffer.trim()) {
      pushBuffer();
    }
  }

  return chunks.slice(0, 600);
}

export function splitOcrTextIntoPages(rawText: string): ExtractedPage[] {
  const clean = normalizeWhitespace(rawText);
  if (!clean) return [];
  const markerRegex = /===\s*Page\s+(\d+)\s*===/gi;
  const matches = Array.from(clean.matchAll(markerRegex));
  if (matches.length === 0) {
    return [{page_label: 'Page 1 (OCR)', text: clean}];
  }

  const pages: ExtractedPage[] = [];
  for (let i = 0; i < matches.length; i++) {
    const start = (matches[i].index ?? 0) + matches[i][0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? clean.length) : clean.length;
    const pageNum = matches[i][1];
    const body = clean.slice(start, end).trim();
    if (body) {
      pages.push({page_label: `Page ${pageNum} (OCR)`, text: body});
    }
  }
  return pages.length > 0 ? pages : [{page_label: 'Page 1 (OCR)', text: clean}];
}

export async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function buildSuggestedSummary(pages: ExtractedPage[]): string {
  const firstText = pages.map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim();
  if (!firstText) return '';
  return firstText.length > 360 ? `${firstText.slice(0, 357).trim()}…` : firstText;
}

export async function parseUploadedDocument(file: File): Promise<ParsedDocumentResult> {
  if (file.size === 0) {
    throw new Error('Le fichier sélectionné est vide.');
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new Error('Le fichier dépasse la taille maximale autorisée (15 Mo).');
  }

  const file_format = detectFormat(file);

  if (file_format === 'pdf') {
    const data = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjsLib.getDocument({data});
    const pdf = await loadingTask.promise;
    const pages: ExtractedPage[] = [];
    let totalChars = 0;

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let lastY: number | null = null;
      let lineBuf = '';

      for (const item of content.items) {
        if (!('str' in item)) continue;
        const textItem = item as {str: string; transform?: number[]};
        const y = Array.isArray(textItem.transform) ? Math.round(textItem.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
          if (lineBuf.trim()) lines.push(lineBuf.trim());
          lineBuf = textItem.str;
        } else {
          lineBuf += (lineBuf && textItem.str ? ' ' : '') + textItem.str;
        }
        if (y !== null) lastY = y;
      }
      if (lineBuf.trim()) lines.push(lineBuf.trim());

      const pageText = normalizeWhitespace(lines.join('\n'));
      totalChars += pageText.length;
      if (pageText) {
        pages.push({page_label: `Page ${pageNum}`, text: pageText});
      }
    }

    const needsOcr = totalChars < Math.max(40, pdf.numPages * 15);
    const chunks = needsOcr ? [] : chunkExtractedPages(pages);
    return {
      file_format,
      page_count: pdf.numPages,
      pages,
      chunks,
      needsOcr,
      totalChars,
      suggestedSummary: buildSuggestedSummary(pages),
    };
  }

  if (file_format === 'docx') {
    const arrayBuffer = await file.arrayBuffer();
    // extractRawText ne génère jamais de HTML brut
    const result = await mammoth.extractRawText({arrayBuffer});
    const fullText = normalizeWhitespace(result.value ?? '');
    if (!fullText) {
      throw new Error('Aucun texte lisible n’a été extrait de ce fichier Word (.docx).');
    }

    // Découpage en sections logiques (~3500 car.) pour des références précises
    const paragraphs = fullText.split(/\n{2,}/).filter(Boolean);
    const pages: ExtractedPage[] = [];
    let current = '';
    let sectionNum = 1;
    for (const para of paragraphs) {
      if (current && current.length + para.length > 3500) {
        pages.push({page_label: `Section ${sectionNum}`, text: current.trim()});
        sectionNum += 1;
        current = para;
      } else {
        current = current ? `${current}\n\n${para}` : para;
      }
    }
    if (current.trim()) {
      pages.push({page_label: `Section ${sectionNum}`, text: current.trim()});
    }

    const chunks = chunkExtractedPages(pages);
    return {
      file_format,
      page_count: Math.max(1, pages.length),
      pages,
      chunks,
      needsOcr: false,
      totalChars: fullText.length,
      suggestedSummary: buildSuggestedSummary(pages),
    };
  }

  // .txt ou .md
  const rawText = normalizeWhitespace(await file.text());
  if (!rawText) {
    throw new Error('Le fichier texte importé est vide.');
  }
  const paragraphs = rawText.split(/\n{2,}/).filter(Boolean);
  const pages: ExtractedPage[] = [];
  let buf = '';
  let section = 1;
  for (const para of paragraphs) {
    if (buf && buf.length + para.length > 3500) {
      pages.push({page_label: `Section ${section}`, text: buf.trim()});
      section += 1;
      buf = para;
    } else {
      buf = buf ? `${buf}\n\n${para}` : para;
    }
  }
  if (buf.trim()) {
    pages.push({page_label: `Section ${section}`, text: buf.trim()});
  }
  const chunks = chunkExtractedPages(pages);
  return {
    file_format,
    page_count: Math.max(1, pages.length),
    pages,
    chunks,
    needsOcr: false,
    totalChars: rawText.length,
    suggestedSummary: buildSuggestedSummary(pages),
  };
}
