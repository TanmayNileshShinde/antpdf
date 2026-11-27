export interface PdfJsDocumentConfig {
  standardFontDataUrl: string;
  cMapUrl: string;
  cMapPacked: boolean;
}

let workerConfigured = false;

/**
 * Loads pdfjs-dist and configures the local worker source in browser environments.
 */
export async function getPdfJs() {
  const pdfjsLib = await import('pdfjs-dist/build/pdf.js');
  if (typeof window !== 'undefined' && !workerConfigured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
    workerConfigured = true;
  }
  return pdfjsLib;
}

/**
 * Returns environment-appropriate URLs/paths for pdfjs standard fonts and CMaps.
 */
export function getPdfJsDocumentOptions(): PdfJsDocumentConfig {
  if (typeof window !== 'undefined') {
    return {
      standardFontDataUrl: '/pdfjs/standard_fonts/',
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
    };
  }

  const root = process.cwd().replace(/\\/g, '/');
  return {
    standardFontDataUrl: `${root}/node_modules/pdfjs-dist/standard_fonts/`,
    cMapUrl: `${root}/node_modules/pdfjs-dist/cmaps/`,
    cMapPacked: true,
  };
}
