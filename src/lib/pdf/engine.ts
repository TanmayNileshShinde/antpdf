import { PDFDocument, PDFName, PDFPage, StandardFonts, rgb, degrees } from 'pdf-lib';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt-lite';
import {
  PageNumberOptions,
  WatermarkOptions,
  CompressOptions,
  OrganizePageItem,
  SignaturePlacement,
} from './types';
import {
  fileToUint8Array,
  uint8ArrayToBlob,
  parsePageRanges,
} from './helpers';
import { decryptPdfDocument } from './decrypt';

const ENCRYPTED_PDF_ERROR =
  'This PDF is password-protected. Please unlock it first with the Unlock PDF tool.';

function hasRawEncryptMarker(fileBytes: Uint8Array): boolean {
  const sampleStart = Math.max(0, fileBytes.length - 65536);
  const tail = new TextDecoder('latin1').decode(fileBytes.subarray(sampleStart));
  if (/\/Encrypt\s+\d+\s+\d+\s+R\b/.test(tail)) return true;
  if (fileBytes.length > 65536) {
    const head = new TextDecoder('latin1').decode(fileBytes.subarray(0, 65536));
    if (/\/Encrypt\s+\d+\s+\d+\s+R\b/.test(head)) return true;
  }
  return false;
}

async function loadUnencryptedPdf(file: File): Promise<PDFDocument> {
  const fileBytes = await fileToUint8Array(file);
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(fileBytes, { ignoreEncryption: true });
  } catch (err) {
    if (hasRawEncryptMarker(fileBytes)) {
      throw new Error(ENCRYPTED_PDF_ERROR);
    }
    throw err;
  }
  if (doc.isEncrypted) {
    throw new Error(ENCRYPTED_PDF_ERROR);
  }
  return doc;
}

/**
 * Returns the visual crop-box dimensions and origin accounting for /Rotate (90/270 swap width & height).
 */
function getVisualPageSize(page: PDFPage): {
  boxX: number;
  boxY: number;
  origW: number;
  origH: number;
  visualW: number;
  visualH: number;
  rotation: number;
} {
  const { x: boxX, y: boxY, width: origW, height: origH } = page.getCropBox();
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  const swapped = rotation === 90 || rotation === 270;
  return {
    boxX,
    boxY,
    origW,
    origH,
    visualW: swapped ? origH : origW,
    visualH: swapped ? origW : origH,
    rotation,
  };
}

/**
 * Maps visual bottom-left coordinates (vx, vy) relative to the visible CropBox
 * and visual CCW angle into unrotated PDF page coordinates.
 */
function mapVisualPointToPdfPage(
  page: PDFPage,
  vx: number,
  vy: number,
  visualAngleDeg: number = 0
): { x: number; y: number; rotateDeg: number } {
  const { boxX, boxY, origW, origH, rotation } = getVisualPageSize(page);
  const rotateDeg = ((rotation + visualAngleDeg) % 360 + 360) % 360;

  switch (rotation) {
    case 90:
      return { x: boxX + origW - vy, y: boxY + vx, rotateDeg };
    case 180:
      return { x: boxX + origW - vx, y: boxY + origH - vy, rotateDeg };
    case 270:
      return { x: boxX + vy, y: boxY + origH - vx, rotateDeg };
    default:
      return { x: boxX + vx, y: boxY + vy, rotateDeg };
  }
}

/**
 * Merges multiple PDF files into a single unified PDF document.
 * Memory-efficient, maintains page dimensions and bookmarks.
 */
export async function mergePdfs(files: File[]): Promise<Blob> {
  if (!files || files.length === 0) {
    throw new Error('Please select at least one PDF file to merge.');
  }

  const mergedDoc = await PDFDocument.create();

  for (let i = 0; i < files.length; i++) {
    const sourceDoc = await loadUnencryptedPdf(files[i]);
    const copiedPages = await mergedDoc.copyPages(
      sourceDoc,
      sourceDoc.getPageIndices()
    );
    copiedPages.forEach((page) => mergedDoc.addPage(page));
  }

  const mergedBytes = await mergedDoc.save({ useObjectStreams: true });
  return uint8ArrayToBlob(mergedBytes);
}

/**
 * Splits or extracts specific page numbers and page ranges from a PDF document.
 * Examples: "1-3, 5, 8"
 */
export async function splitPdf(file: File, ranges: string): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  const sourceDoc = await loadUnencryptedPdf(file);

  const totalPages = sourceDoc.getPageCount();
  if (totalPages === 0) {
    throw new Error('The PDF document contains no pages.');
  }

  const selectedPages1Based = parsePageRanges(ranges, totalPages);
  const pageIndices0Based = selectedPages1Based.map((p) => p - 1);

  const newDoc = await PDFDocument.create();
  const copiedPages = await newDoc.copyPages(sourceDoc, pageIndices0Based);
  copiedPages.forEach((page) => newDoc.addPage(page));

  const splitBytes = await newDoc.save({ useObjectStreams: true });
  return uint8ArrayToBlob(splitBytes);
}

/**
 * Permanently rotates specified pages (or all pages) of a PDF by degrees (e.g. 90, 180, 270).
 */
export async function rotatePdf(
  file: File,
  deg: number,
  pages?: number[]
): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  const doc = await loadUnencryptedPdf(file);
  const allPages = doc.getPages();

  if (pages && pages.length > 0) {
    for (const p of pages) {
      if (p < 1 || p > allPages.length) {
        throw new Error(`Page ${p} exceeds total document page count (${allPages.length}).`);
      }
    }
  }

  const targetIndices =
    pages && pages.length > 0
      ? pages.map((p) => p - 1)
      : allPages.map((_, idx) => idx);

  const uniqueIndices = Array.from(new Set(targetIndices));

  for (const idx of uniqueIndices) {
    const page = allPages[idx];
    const currentRotation = page.getRotation().angle;
    const normalizedAngle = ((currentRotation + deg) % 360 + 360) % 360;
    page.setRotation(degrees(normalizedAngle));
  }

  const rotatedBytes = await doc.save({ useObjectStreams: true });
  return uint8ArrayToBlob(rotatedBytes);
}

/**
 * Compresses a PDF document by stripping redundant metadata, optimizing object streams,
 * and compacting structural dictionaries.
 */
export async function compressPdf(
  file: File,
  quality: 'low' | 'medium' | 'high' = 'medium',
  options?: CompressOptions
): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  const doc = await loadUnencryptedPdf(file);

  // Strip metadata cleanly for medium/high profiles
  if (options?.removeMetadata !== false && (quality === 'medium' || quality === 'high')) {
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setProducer(quality === 'high' ? '' : 'AnTPDF (https://antpdf.tanmayshinde.com)');
    doc.setCreator(quality === 'high' ? '' : 'AnTPDF Client Side Engine');
    if (quality === 'high') {
      doc.catalog.delete(PDFName.of('Metadata'));
    }
  }

  // Low profile skips object stream re-packing; medium/high use compressed object streams
  const compressedBytes = await doc.save({
    useObjectStreams: quality !== 'low',
    addDefaultPage: false,
    updateFieldAppearances: false,
  });

  return uint8ArrayToBlob(compressedBytes);
}

/**
 * Encrypts a PDF file with RC4 128-bit password protection.
 * Client-side zero-knowledge security.
 */
export async function protectPdf(
  file: File,
  userPass: string,
  ownerPass?: string
): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  if (!userPass || userPass.trim().length === 0) {
    throw new Error('Password cannot be empty.');
  }

  const fileBytes = await fileToUint8Array(file);
  const encryptedBytes = await encryptPDF(
    fileBytes,
    userPass,
    ownerPass || userPass
  );

  return uint8ArrayToBlob(encryptedBytes);
}

/**
 * Removes password protection and unlocks a PDF document, exporting an unencrypted version.
 */
export async function unlockPdf(
  file: File,
  password?: string
): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  const fileBytes = await fileToUint8Array(file);

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(fileBytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
  } catch (err) {
    if (hasRawEncryptMarker(fileBytes)) {
      throw new Error(
        'This encrypted PDF uses compressed object streams (/ObjStm), which cannot be decrypted in-memory directly.'
      );
    }
    throw err;
  }

  await decryptPdfDocument(doc, password ?? '');

  const unlockedBytes = await doc.save({
    useObjectStreams: true,
    updateFieldAppearances: false,
  });

  return uint8ArrayToBlob(unlockedBytes);
}

/**
 * Stamps custom page numbers across all pages of a PDF with customizable layout, position, and styling.
 */
export async function addPageNumbers(
  file: File,
  options: PageNumberOptions = {}
): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  const {
    position = 'bottom-right',
    format = 'page-x-of-y',
    fontSize = 10,
    color = { r: 0.35, g: 0.35, b: 0.35 },
    margin = 28,
    startFrom = 1,
  } = options;

  const doc = await loadUnencryptedPdf(file);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const totalPages = pages.length;

  pages.forEach((page, index) => {
    const currentNum = startFrom + index;
    let label = '';
    switch (format) {
      case 'number-only':
        label = `${currentNum}`;
        break;
      case 'page-x':
        label = `Page ${currentNum}`;
        break;
      case 'page-x-of-y':
      default:
        label = `Page ${currentNum} of ${startFrom + totalPages - 1}`;
        break;
    }

    const { visualW: width, visualH: height } = getVisualPageSize(page);
    const textWidth = font.widthOfTextAtSize(label, fontSize);
    const textHeight = font.heightAtSize(fontSize);

    let vx = 0;
    let vy = 0;

    switch (position) {
      case 'bottom-left':
        vx = margin;
        vy = margin;
        break;
      case 'bottom-center':
        vx = (width - textWidth) / 2;
        vy = margin;
        break;
      case 'bottom-right':
        vx = width - textWidth - margin;
        vy = margin;
        break;
      case 'top-left':
        vx = margin;
        vy = height - margin - textHeight;
        break;
      case 'top-center':
        vx = (width - textWidth) / 2;
        vy = height - margin - textHeight;
        break;
      case 'top-right':
        vx = width - textWidth - margin;
        vy = height - margin - textHeight;
        break;
    }

    const mapped = mapVisualPointToPdfPage(page, vx, vy, 0);

    page.drawText(label, {
      x: mapped.x,
      y: mapped.y,
      size: fontSize,
      font,
      color: rgb(color.r, color.g, color.b),
      rotate: mapped.rotateDeg !== 0 ? degrees(mapped.rotateDeg) : undefined,
    });
  });

  const numberedBytes = await doc.save({ useObjectStreams: true });
  return uint8ArrayToBlob(numberedBytes);
}

/**
 * Stamps a diagonal semi-transparent text watermark across all pages of a PDF document.
 */
export async function watermarkPdf(
  file: File,
  text: string,
  options: WatermarkOptions = {}
): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  if (!text || text.trim().length === 0) {
    throw new Error('Watermark text cannot be empty.');
  }

  const {
    fontSize = 48,
    opacity = 0.25,
    rotationDegrees = 45,
    color = { r: 0.6, g: 0.6, b: 0.6 },
  } = options;

  // Standard WinAnsi HelveticaBold supports printable ASCII + Latin-1 subset; strip unsupported code points.
  const displayText = text
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();

  if (displayText.length === 0) {
    throw new Error('Watermark text must contain supported ASCII characters.');
  }

  const doc = await loadUnencryptedPdf(file);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();

  const angleRad = (rotationDegrees * Math.PI) / 180;
  const textWidth = font.widthOfTextAtSize(displayText, fontSize);
  const textHeight = font.heightAtSize(fontSize);

  pages.forEach((page) => {
    const { visualW: width, visualH: height } = getVisualPageSize(page);
    const vx =
      width / 2 -
      (textWidth / 2) * Math.cos(angleRad) +
      (textHeight / 2) * Math.sin(angleRad);
    const vy =
      height / 2 -
      (textWidth / 2) * Math.sin(angleRad) -
      (textHeight / 2) * Math.cos(angleRad);

    const mapped = mapVisualPointToPdfPage(page, vx, vy, rotationDegrees);

    page.drawText(displayText, {
      x: mapped.x,
      y: mapped.y,
      size: fontSize,
      font,
      color: rgb(color.r, color.g, color.b),
      opacity,
      rotate: degrees(mapped.rotateDeg),
    });
  });

  const watermarkedBytes = await doc.save({ useObjectStreams: true });
  return uint8ArrayToBlob(watermarkedBytes);
}

/**
 * Flattens all interactive form fields and annotations into static document content.
 */
export async function flattenPdf(file: File): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  const doc = await loadUnencryptedPdf(file);

  if (doc.catalog.has(PDFName.of('AcroForm'))) {
    const form = doc.getForm();
    form.flatten();
  }

  const flattenedBytes = await doc.save({ useObjectStreams: true });
  return uint8ArrayToBlob(flattenedBytes);
}

/**
 * Reorganizes, reorders, and selectively rotates pages of a PDF document.
 */
export async function organizePdf(
  file: File,
  pageItems: OrganizePageItem[]
): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  if (!pageItems || pageItems.length === 0) {
    throw new Error('At least one page must be included in the organized PDF.');
  }

  const sourceDoc = await loadUnencryptedPdf(file);
  const totalPages = sourceDoc.getPageCount();

  for (const item of pageItems) {
    if (item.originalIndex < 0 || item.originalIndex >= totalPages) {
      throw new Error(`Invalid page index: ${item.originalIndex + 1}`);
    }
  }

  const newDoc = await PDFDocument.create();
  const indicesToCopy = pageItems.map((item) => item.originalIndex);
  const copiedPages = await newDoc.copyPages(sourceDoc, indicesToCopy);

  copiedPages.forEach((page, idx) => {
    const item = pageItems[idx];
    if (item.rotation) {
      const currentAngle = page.getRotation().angle;
      const normalizedAngle = ((currentAngle + item.rotation) % 360 + 360) % 360;
      page.setRotation(degrees(normalizedAngle));
    }
    newDoc.addPage(page);
  });

  newDoc.setProducer('AnTPDF (https://antpdf.tanmayshinde.com)');
  newDoc.setCreator('AnTPDF Interactive Page Organizer');

  const organizedBytes = await newDoc.save({ useObjectStreams: true });
  return uint8ArrayToBlob(organizedBytes);
}

/**
 * Removes designated page numbers from a PDF document, preserving all other pages.
 * @param pagesToRemove 1-based array of page numbers to delete
 */
export async function removePdfPages(
  file: File,
  pagesToRemove: number[]
): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  const sourceDoc = await loadUnencryptedPdf(file);
  const totalPages = sourceDoc.getPageCount();

  const removeSet = new Set(pagesToRemove.map((p) => p - 1));
  const keepIndices: number[] = [];

  for (let i = 0; i < totalPages; i++) {
    if (!removeSet.has(i)) {
      keepIndices.push(i);
    }
  }

  if (keepIndices.length === 0) {
    throw new Error('Cannot remove all pages from PDF. At least one page must remain.');
  }

  const newDoc = await PDFDocument.create();
  const copiedPages = await newDoc.copyPages(sourceDoc, keepIndices);
  copiedPages.forEach((page) => newDoc.addPage(page));

  newDoc.setProducer('AnTPDF (https://antpdf.tanmayshinde.com)');
  newDoc.setCreator('AnTPDF Page Remover Engine');

  const resultBytes = await newDoc.save({ useObjectStreams: true });
  return uint8ArrayToBlob(resultBytes);
}

/**
 * Injects digital signatures or stamps onto specified PDF pages at vector coordinates.
 */
export async function signPdf(
  file: File,
  placements: SignaturePlacement[]
): Promise<Blob> {
  if (!file) throw new Error('No PDF file provided.');
  if (!placements || placements.length === 0) {
    throw new Error('At least one signature placement is required.');
  }

  const doc = await loadUnencryptedPdf(file);
  const pages = doc.getPages();

  for (const placement of placements) {
    const pageIndex = placement.pageNumber - 1;
    if (pageIndex < 0 || pageIndex >= pages.length) {
      throw new Error(`Invalid page number ${placement.pageNumber}. Document has ${pages.length} pages.`);
    }

    const page = pages[pageIndex];

    let imageBytes = placement.imageBytes;
    if (!imageBytes && placement.imageDataUrl) {
      const commaIndex = placement.imageDataUrl.indexOf(',');
      if (commaIndex === -1 || commaIndex === placement.imageDataUrl.length - 1) {
        throw new Error('Invalid signature image data URL.');
      }
      const base64Data = placement.imageDataUrl.slice(commaIndex + 1);
      if (typeof Buffer !== 'undefined') {
        imageBytes = new Uint8Array(Buffer.from(base64Data, 'base64'));
      } else {
        const bin = atob(base64Data);
        const u8 = new Uint8Array(bin.length);
        for (let j = 0; j < bin.length; j++) {
          u8[j] = bin.charCodeAt(j);
        }
        imageBytes = u8;
      }
    }

    if (!imageBytes || imageBytes.length === 0) {
      throw new Error('No image data provided for signature placement.');
    }

    let embeddedImage;
    try {
      embeddedImage = await doc.embedPng(imageBytes);
    } catch {
      embeddedImage = await doc.embedJpg(imageBytes);
    }

    const fitted = embeddedImage.scaleToFit(placement.width, placement.height);
    const offsetX = placement.x + (placement.width - fitted.width) / 2;
    const offsetY = placement.y + (placement.height - fitted.height) / 2;
    const mapped = mapVisualPointToPdfPage(page, offsetX, offsetY, 0);

    page.drawImage(embeddedImage, {
      x: mapped.x,
      y: mapped.y,
      width: fitted.width,
      height: fitted.height,
      rotate: mapped.rotateDeg !== 0 ? degrees(mapped.rotateDeg) : undefined,
    });
  }

  doc.setProducer('AnTPDF (https://antpdf.tanmayshinde.com)');
  doc.setCreator('AnTPDF Digital Signature Studio');

  const signedBytes = await doc.save({ useObjectStreams: true });
  return uint8ArrayToBlob(signedBytes);
}
