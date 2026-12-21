/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import QRCode from 'qrcode';
import { SavedListing, DiscogsRelease, ConditionSelection, PricingConfig, SalesChannel } from '../types';

export type QRCodeMode = 'compact' | 'link' | 'full';

export interface QRCodePayloadOptions {
  mode?: QRCodeMode;
}

export type ThermalFormatType =
  | 'thermal-58mm'
  | 'thermal-80mm'
  | 'sticker-40x25'
  | 'sticker-50x30'
  | 'sticker-60x40'
  | 'sticker-80x50';

/**
 * Generates or returns the canonical unique barcode (VD-XXXXXXXX) for a listing.
 */
export function getCanonicalBarcode(listing?: { id?: string; barcode?: string } | null): string {
  const existing = (listing?.barcode || '').trim();
  if (existing) return existing;
  const rawId = String(listing?.id || 'ITEM').replace(/^(list_|lote_|manual_|listing-)/i, '');
  const cleanId = rawId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const suffix = cleanId.slice(-8) || String(Date.now()).slice(-8);
  return `VD-${suffix}`;
}

/**
 * Resolves the accurate effective sale price (respects active promotion and directPrice).
 */
export function getListingSalePrice(listing?: {
  pricing?: Partial<PricingConfig>;
  promoActive?: boolean;
  promoPrice?: number;
} | null): number {
  const p = listing?.pricing;
  if (p?.promoActive && Number(p.promoPrice) > 0) return Number(p.promoPrice);
  if (listing?.promoActive && Number(listing.promoPrice) > 0) return Number(listing.promoPrice);
  if (Number(p?.directPrice) > 0) return Number(p!.directPrice);
  if (Number(p?.basePriceBrl) > 0) return Number(p!.basePriceBrl);
  return 0;
}

/**
 * Formats a numeric BRL price as "R$ 120,00".
 */
export function formatBrlPrice(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return `R$ ${num.toFixed(2).replace('.', ',')}`;
}

/**
 * Builds a real scannable deep-link URL using the current app origin so
 * even a phone's native camera app opens the exact disc inside the store/POS.
 */
export function getQrScanUrl(listing: { id?: string; barcode?: string }): string {
  const barcode = getCanonicalBarcode(listing);
  const origin =
    typeof window !== 'undefined' && window.location?.origin && !window.location.origin.startsWith('file:')
      ? window.location.origin
      : 'https://valdirdiscos.app';
  return `${origin}/?scan=${encodeURIComponent(barcode)}`;
}

/**
 * Formats QR code payload.
 * For thermal stickers, ALWAYS prefer 'compact' ("VALDIR|id|barcode") or 'link' ("https://...?scan=barcode"):
 * both stay low-density (Version 2-4) with large crisp modules that scan reliably on 203dpi thermal printers.
 */
export function formatDiscQRCodePayload(
  listing: {
    id?: string;
    barcode?: string;
    release: DiscogsRelease;
    condition?: ConditionSelection;
    pricing?: PricingConfig;
    drawer?: string;
    salesChannels?: SalesChannel[];
    promoActive?: boolean;
    promoPrice?: number;
  },
  options: QRCodePayloadOptions = { mode: 'compact' }
): string {
  const mode = options.mode || 'compact';
  const id = String(listing?.id || 'ITEM-NOVO').trim();
  const barcode = getCanonicalBarcode(listing);

  if (mode === 'link') {
    return getQrScanUrl({ id, barcode });
  }

  if (mode === 'compact') {
    // Ultra-short, deterministic, zero special characters -> large crisp QR squares on thermal paper
    return `VALDIR|${id}|${barcode}`;
  }

  // Full structured format (human and machine readable, only when explicitly requested)
  const artist = listing.release.artist || 'Artista Desconhecido';
  const title = listing.release.title || 'Álbum';
  const drawer = listing.drawer?.trim() || 'SEM_LOC';
  const mediaCond = listing.condition?.mediaCondition || 'VG+';
  const sleeveCond = listing.condition?.sleeveCondition || 'VG+';
  const price = formatBrlPrice(getListingSalePrice(listing));
  const year = listing.release.year || '';
  const country = listing.release.country || 'Brasil';
  const catno = listing.release.catno || '';
  const channels = (listing.salesChannels || ['physical_store', 'online_store', 'shopee', 'mercadolivre'])
    .map(c => {
      switch (c) {
        case 'physical_store': return 'FISICA';
        case 'online_store': return 'ONLINE';
        case 'shopee': return 'SHOPEE';
        case 'mercadolivre': return 'ML';
        default: return c;
      }
    }).join(',');

  return [
    `=== VALDIR DISCOS - CADASTRO ===`,
    `ID: ${id}`,
    `COD: ${barcode}`,
    `ARTISTA: ${artist}`,
    `ALBUM: ${title}`,
    `ANO: ${year} | PAIS: ${country}`,
    `CAT: ${catno}`,
    `LOC/GAVETA: ${drawer}`,
    `CONSERVACAO: ${mediaCond}/${sleeveCond}`,
    `VALOR: ${price}`,
    `CANAIS: ${channels}`,
    `================================`
  ].join('\n');
}

/**
 * Extracts and parses any scanned QR code / Barcode text or URL.
 */
export function parseScannedCode(rawText: string): {
  id?: string;
  barcode?: string;
  drawer?: string;
  catno?: string;
  isDiscogs?: boolean;
  discogsId?: string;
  rawText: string;
} {
  const text = (rawText || '').trim();
  if (!text) {
    return { rawText: '' };
  }

  // 1. Try parsing JSON if it's a JSON payload
  if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) {
    try {
      const data = JSON.parse(text);
      if (data && typeof data === 'object') {
        return {
          id: data.id || data.listingId || undefined,
          barcode: data.barcode || data.code || data.cod || undefined,
          drawer: data.drawer || data.gaveta || undefined,
          catno: data.catno || data.catalogNumber || undefined,
          discogsId: data.discogsId || data.releaseId ? String(data.discogsId || data.releaseId) : undefined,
          rawText: text
        };
      }
    } catch {}
  }

  // 2. Check URL with ?scan= / ?codigo= / ?qr= / ?id= query param (from native phone camera or deep link)
  if (/^https?:\/\//i.test(text) || text.includes('?scan=') || text.includes('&scan=')) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(text) ? text : `https://valdirdiscos.app/${text.replace(/^\/+/, '')}`;
      const u = new URL(normalizedUrl);
      const scanParam = u.searchParams.get('scan') || u.searchParams.get('codigo') || u.searchParams.get('qr') || u.searchParams.get('barcode');
      const idParam = u.searchParams.get('item') || u.searchParams.get('id');
      if (scanParam) {
        const inner = parseScannedCode(scanParam);
        return { ...inner, rawText: text };
      }
      if (idParam) {
        return { id: idParam.trim(), rawText: text };
      }
    } catch {}
  }

  // 3. URL path with listing ID or barcode e.g. /item/list_... or /item/VD-...
  const urlItemMatch = text.match(/\/item\/([^\s\/?#]+)/i);
  if (urlItemMatch) {
    const token = decodeURIComponent(urlItemMatch[1]).trim();
    if (/^VD[-_\s]?/i.test(token)) {
      return { barcode: token.toUpperCase(), id: token, rawText: text };
    }
    return { id: token, rawText: text };
  }

  // 4. Discogs Release URL or Master URL
  const discogsMatch = text.match(/discogs\.com\/(?:[a-z]{2}\/)?(?:release|master)\/(\d+)/i);
  if (discogsMatch) {
    return { isDiscogs: true, discogsId: discogsMatch[1], rawText: text };
  }

  // 5. Compact payload: VALDIR|id|barcode|drawer|... or VD|id|barcode
  if (text.startsWith('VALDIR|') || text.startsWith('VD|')) {
    const parts = text.split('|').map(p => p.trim());
    // Support both VALDIR|id|barcode and VD|barcode
    if (parts.length === 2 && parts[1]) {
      return { barcode: parts[1], id: parts[1], rawText: text };
    }
    return {
      id: parts[1] || undefined,
      barcode: parts[2] || undefined,
      drawer: parts[3] || undefined,
      rawText: text
    };
  }

  // 6. Direct listing ID (list_, lote_, manual_, listing-)
  if (/^(list_|lote_|manual_|listing-)/i.test(text)) {
    return { id: text, rawText: text };
  }

  // 7. VD Barcode pattern e.g. VD-17240192, VD17240192, VD 17240192
  const vdMatch = text.match(/^VD[\s-_]?([A-Z0-9_-]{3,})$/i);
  if (vdMatch) {
    return { barcode: `VD-${vdMatch[1].toUpperCase()}`, rawText: text };
  }

  // 8. Full multi-line payload parser from thermal ticket or QR label
  if (text.includes('VALDIR DISCOS') || /ID:\s*(list_|lote_|manual_)/i.test(text) || /COD(?:IGO)?:\s*VD-/i.test(text)) {
    const idMatch = text.match(/ID:\s*([^\s\n\r]+)/i);
    const codMatch = text.match(/COD(?:IGO)?:\s*([^\s\n\r]+)/i);
    const locMatch = text.match(/(?:LOC\/GAVETA|GAVETA|LOC):\s*([^\n\r]+)/i);
    const catMatch = text.match(/CAT(?:ALOGO)?:\s*([^\n\r]+)/i);
    return {
      id: idMatch ? idMatch[1].trim() : undefined,
      barcode: codMatch ? codMatch[1].trim() : undefined,
      drawer: locMatch ? locMatch[1].trim() : undefined,
      catno: catMatch ? catMatch[1].trim() : undefined,
      rawText: text
    };
  }

  // 9. Pure numeric Discogs ID or Barcode (between 4 and 14 digits)
  if (/^\d{4,14}$/.test(text)) {
    return { isDiscogs: true, discogsId: text, barcode: text, rawText: text };
  }

  // Fallback: return raw text
  return { id: text, barcode: text, rawText: text };
}

/**
 * Shared, bug-free matching engine for finding a listing from any scanned QR/barcode string.
 * Guards against empty barcodes causing false positives.
 */
export function findListingByScannedCode(
  listings: SavedListing[],
  rawText: string
): SavedListing | undefined {
  const rawClean = (rawText || '').trim();
  if (!rawClean || !Array.isArray(listings) || listings.length === 0) return undefined;

  const parsed = parseScannedCode(rawClean);
  const stripPrefix = (s: string) => s.replace(/^(list_|lote_|manual_|listing-)/i, '');
  const alnum = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

  // 1. Exact ID match (supports list_, lote_, manual_, or stripped suffix)
  if (parsed.id) {
    const targetId = parsed.id.trim();
    const targetStripped = stripPrefix(targetId);
    const byId = listings.find(l => {
      const lid = String(l.id || '').trim();
      if (!lid) return false;
      return (
        lid === targetId ||
        lid.toLowerCase() === targetId.toLowerCase() ||
        (targetStripped.length >= 6 && stripPrefix(lid) === targetStripped)
      );
    });
    if (byId) return byId;
  }

  // 2. Exact / canonical barcode match (NEVER match empty strings!)
  const candidateBarcodes = [parsed.barcode, rawClean]
    .map(v => String(v || '').trim())
    .filter(v => v.length >= 3);

  for (const cand of candidateBarcodes) {
    const candUpper = cand.toUpperCase();
    const candClean = alnum(cand);
    if (!candClean) continue;

    // 2a. Exact match on stored barcode or canonical barcode
    const exactBc = listings.find(l => {
      const storedBc = (l.barcode || '').trim().toUpperCase();
      const canonicalBc = getCanonicalBarcode(l).toUpperCase();
      return (
        (storedBc && (storedBc === candUpper || alnum(storedBc) === candClean)) ||
        canonicalBc === candUpper ||
        alnum(canonicalBc) === candClean
      );
    });
    if (exactBc) return exactBc;

    // 2b. Suffix match (>= 6 alphanumeric chars, handles scanners stripping "VD-" prefix)
    if (candClean.length >= 6) {
      const suffixBc = listings.find(l => {
        const storedClean = alnum(l.barcode || '');
        const canonicalClean = alnum(getCanonicalBarcode(l));
        return (
          (storedClean.length >= 6 && (storedClean.endsWith(candClean) || candClean.endsWith(storedClean))) ||
          (canonicalClean.length >= 6 && (canonicalClean.endsWith(candClean) || candClean.endsWith(canonicalClean)))
        );
      });
      if (suffixBc) return suffixBc;
    }
  }

  // 3. Discogs release ID match
  if (parsed.discogsId) {
    const byDiscogs = listings.find(l => String(l.release?.id ?? '') === parsed.discogsId);
    if (byDiscogs) return byDiscogs;
  }

  // 4. Catalog number match (e.g. SMAS-2653)
  const targetCatRaw = (parsed.catno || (rawClean.length >= 4 && !rawClean.includes('|') && !rawClean.includes('http') ? rawClean : '')).trim();
  if (targetCatRaw) {
    const targetCat = targetCatRaw.toLowerCase().replace(/[\s\-_/]/g, '');
    if (targetCat.length >= 4) {
      const byCat = listings.find(l => {
        const itemCat = String(l.release?.catno || '').toLowerCase().replace(/[\s\-_/]/g, '');
        if (!itemCat || itemCat.length < 3) return false;
        return itemCat === targetCat || itemCat.includes(targetCat);
      });
      if (byCat) return byCat;
    }
  }

  // 5. Fallback: artist + title search when user types text manually
  if (rawClean.length >= 4 && !rawClean.includes('|') && !/^https?:\/\//i.test(rawClean)) {
    const q = rawClean.toLowerCase();
    const byText = listings.find(l => {
      const title = String(l.release?.title || '').toLowerCase();
      const artist = String(l.release?.artist || '').toLowerCase();
      const combined = `${artist} ${title}`.trim();
      return title === q || artist === q || combined.includes(q) || title.includes(q);
    });
    if (byText) return byText;
  }

  return undefined;
}

/**
 * Returns user-friendly name for a sales channel
 */
export function getSalesChannelMeta(channel: SalesChannel): {
  id: SalesChannel;
  name: string;
  shortName: string;
  badgeColor: string;
  iconBg: string;
  textColor: string;
  description: string;
} {
  switch (channel) {
    case 'physical_store':
      return {
        id: 'physical_store',
        name: 'Loja Física (Balcão)',
        shortName: 'Física',
        badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
        iconBg: 'bg-emerald-500 text-white',
        textColor: 'text-emerald-700',
        description: 'Disponível no acervo físico, prateleiras e gavetas da loja.'
      };
    case 'online_store':
      return {
        id: 'online_store',
        name: 'Loja Própria Online',
        shortName: 'Online',
        badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-300',
        iconBg: 'bg-indigo-600 text-white',
        textColor: 'text-indigo-700',
        description: 'Exibido na vitrine digital e catálogo web próprio para clientes.'
      };
    case 'shopee':
      return {
        id: 'shopee',
        name: 'Shopee',
        shortName: 'Shopee',
        badgeColor: 'bg-orange-100 text-orange-800 border-orange-300',
        iconBg: 'bg-orange-500 text-white',
        textColor: 'text-orange-700',
        description: 'Anunciado na plataforma de marketplace da Shopee.'
      };
    case 'mercadolivre':
      return {
        id: 'mercadolivre',
        name: 'Mercado Livre',
        shortName: 'Mercado Livre',
        badgeColor: 'bg-amber-100 text-amber-900 border-amber-300',
        iconBg: 'bg-amber-400 text-slate-900',
        textColor: 'text-amber-700',
        description: 'Anunciado na plataforma de marketplace do Mercado Livre.'
      };
    case 'none':
    default:
      return {
        id: 'none',
        name: 'Sem Canal',
        shortName: 'Inativo',
        badgeColor: 'bg-slate-100 text-slate-700 border-slate-300',
        iconBg: 'bg-slate-500 text-white',
        textColor: 'text-slate-600',
        description: 'Item fora dos canais de venda ativos.'
      };
  }
}

/**
 * Generates a crisp, high-contrast QR Code base64 Data URL with generous quiet zone.
 */
export async function generateDiscQRCode(
  text: string,
  options?: {
    width?: number;
    margin?: number;
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
    color?: { dark: string; light: string };
  }
): Promise<string> {
  try {
    return await QRCode.toDataURL(text, {
      width: options?.width || 320,
      margin: options?.margin ?? 2,
      color: {
        dark: options?.color?.dark || '#000000',
        light: options?.color?.light || '#ffffff'
      },
      errorCorrectionLevel: options?.errorCorrectionLevel || 'M'
    });
  } catch (err) {
    console.error('Error generating QR code:', err);
    return '';
  }
}

/**
 * Converts a canvas to pure 1-bit black (#000000) & white (#FFFFFF) so 203dpi thermal
 * print heads never produce blurry gray anti-aliasing around QR modules or text.
 */
function binarizeCanvasToThermal1Bit(canvas: HTMLCanvasElement, threshold = 165): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = luma > threshold ? 255 : 0;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Truncates text smoothly to fit inside maxWidth pixels on canvas (prevents clipping/overlap).
 */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(clipped + '…').width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return clipped + '…';
}

/**
 * Draws a crisp QR code directly onto canvas using QRCode.create modules matrix
 * so every module lands on exact integer pixel boundaries (zero scaling blur on thermal paper!).
 */
function drawCrispQRMatrix(
  ctx: CanvasRenderingContext2D,
  payload: string,
  x: number,
  y: number,
  targetSize: number,
  quietZoneModules = 2
): { drawnSize: number; offsetX: number; offsetY: number } {
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const totalModules = moduleCount + quietZoneModules * 2;
  const modulePx = Math.max(2, Math.floor(targetSize / totalModules));
  const actualSize = totalModules * modulePx;
  const offsetX = Math.round(x + (targetSize - actualSize) / 2);
  const offsetY = Math.round(y + (targetSize - actualSize) / 2);

  // Pure white quiet zone background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(offsetX, offsetY, actualSize, actualSize);

  // Pure black modules on exact integer pixels
  ctx.fillStyle = '#000000';
  const data = qr.modules.data;
  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (data[row * moduleCount + col]) {
        ctx.fillRect(
          offsetX + (col + quietZoneModules) * modulePx,
          offsetY + (row + quietZoneModules) * modulePx,
          modulePx,
          modulePx
        );
      }
    }
  }

  return { drawnSize: actualSize, offsetX, offsetY };
}

/**
 * Returns physical page dimensions (mm) for a thermal format.
 */
export function getThermalFormatDimensionsMm(format: ThermalFormatType): { widthMm: number; heightMm?: number; label: string; subtitle: string } {
  switch (format) {
    case 'sticker-40x25':
      return { widthMm: 40, heightMm: 25, label: 'Adesivo 40x25 mm', subtitle: 'Compacta (lombada/capa)' };
    case 'sticker-50x30':
      return { widthMm: 50, heightMm: 30, label: 'Adesivo 50x30 mm', subtitle: 'Padrão mais usado (Elgin/Argox)' };
    case 'sticker-60x40':
      return { widthMm: 60, heightMm: 40, label: 'Adesivo 60x40 mm', subtitle: 'Grande p/ capa de LP' };
    case 'sticker-80x50':
      return { widthMm: 80, heightMm: 50, label: 'Adesivo 80x50 mm', subtitle: 'Extra grande (vitrine)' };
    case 'thermal-58mm':
      return { widthMm: 58, heightMm: 82, label: 'Bobina 58 mm', subtitle: 'Cupom térmico 2"' };
    case 'thermal-80mm':
    default:
      return { widthMm: 80, heightMm: 95, label: 'Bobina 80 mm', subtitle: 'Cupom térmico largo' };
  }
}

/**
 * Prints one or more label PNG data URLs via a hidden iframe (NEVER uses window.open!),
 * so it works reliably on desktop, Android Chrome, and inside embedded previews.
 */
export async function printImagesWithoutPopup(
  dataUrls: string[],
  options: { widthMm: number; heightMm?: number; title?: string }
): Promise<boolean> {
  if (typeof document === 'undefined' || dataUrls.length === 0) return false;
  const { widthMm, heightMm, title = 'Etiquetas Valdir Discos' } = options;
  const pageSizeCss = heightMm ? `${widthMm}mm ${heightMm}mm` : `${widthMm}mm auto`;

  return new Promise<boolean>((resolve) => {
    try {
      const existing = document.getElementById('valdir-thermal-print-iframe');
      if (existing) existing.remove();

      const iframe = document.createElement('iframe');
      iframe.id = 'valdir-thermal-print-iframe';
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.opacity = '0';
      iframe.style.pointerEvents = 'none';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const imgsHtml = dataUrls
        .map(
          (url) => `<div class="page"><img src="${url}" alt="etiqueta" /></div>`
        )
        .join('');

      const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>${title.replace(/</g, '&lt;')}</title>
<style>
  @page {
    size: ${pageSizeCss};
    margin: 0;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
  }
  .page {
    width: ${widthMm}mm;
    ${heightMm ? `height: ${heightMm}mm;` : ''}
    display: flex;
    align-items: center;
    justify-content: center;
    page-break-after: always;
    break-after: page;
    overflow: hidden;
  }
  .page:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  img {
    width: ${widthMm}mm;
    ${heightMm ? `height: ${heightMm}mm; object-fit: contain;` : 'height: auto;'}
    display: block;
    image-rendering: pixelated;
    image-rendering: crisp-edges;
  }
</style>
</head>
<body>${imgsHtml}</body>
</html>`;

      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        iframe.remove();
        resolve(false);
        return;
      }

      doc.open();
      doc.write(html);
      doc.close();

      const imgs = Array.from(doc.images);
      const waitImages = imgs.map(
        (img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((res) => {
                img.onload = () => res();
                img.onerror = () => res();
              })
      );

      Promise.all(waitImages).then(() => {
        setTimeout(() => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            resolve(true);
          } catch (e) {
            console.error('Erro ao acionar impressão no iframe:', e);
            resolve(false);
          } finally {
            setTimeout(() => {
              iframe.remove();
            }, 3000);
          }
        }, 120);
      });
    } catch (err) {
      console.error('Erro preparando impressão térmica:', err);
      resolve(false);
    }
  });
}

/**
 * Draws and exports a crisp physical card label to PNG Data URL using HTML5 Canvas.
 */
export async function renderDiscLabelToCanvas(
  listing: {
    id?: string;
    barcode?: string;
    release: DiscogsRelease;
    condition?: ConditionSelection;
    pricing?: PricingConfig;
    drawer?: string;
    promoActive?: boolean;
    promoPrice?: number;
  },
  labelSize: 'standard' | 'compact' | 'minimal' = 'standard',
  qrCodeDataUrl?: string,
  qrMode: QRCodeMode = 'compact'
): Promise<string> {
  const barcode = getCanonicalBarcode(listing);
  const artist = (listing.release.artist || 'ARTISTA DESCONHECIDO').toUpperCase();
  const title = listing.release.title || 'Álbum';
  const drawer = (listing.drawer?.trim() || 'SEM_LOC').toUpperCase();
  const mediaCond = listing.condition?.mediaCondition || 'VG+';
  const sleeveCond = listing.condition?.sleeveCondition || 'VG+';
  const price = formatBrlPrice(getListingSalePrice(listing));
  const year = listing.release.year ? `${listing.release.year}` : '';
  const country = listing.release.country || 'Brasil';
  const labelName = listing.release.label || '';
  const catno = listing.release.catno || '';
  const payload = formatDiscQRCodePayload(listing, { mode: qrMode });

  let qrUrl = qrCodeDataUrl;
  if (!qrUrl) {
    qrUrl = await generateDiscQRCode(payload, { width: 360, margin: 2, color: { dark: '#000000', light: '#ffffff' } });
  }

  const qrImg = new Image();
  await new Promise<void>((resolve) => {
    qrImg.onload = () => resolve();
    qrImg.onerror = () => resolve();
    qrImg.src = qrUrl!;
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return qrUrl || '';
  ctx.imageSmoothingEnabled = false;

  if (labelSize === 'minimal') {
    canvas.width = 600;
    canvas.height = 600;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 600, 600);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, 576, 576);

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('VALDIR DISCOS', 28, 48);

    ctx.fillRect(360, 22, 212, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, barcode, 196), 466, 45);
    ctx.textAlign = 'left';

    if (qrMode !== 'full') {
      drawCrispQRMatrix(ctx, payload, 120, 74, 360, 2);
    } else if (qrImg.width > 0) {
      ctx.drawImage(qrImg, 120, 74, 360, 360);
    }

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, artist, 540), 300, 478);

    ctx.fillStyle = '#334155';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(fitText(ctx, title, 540), 300, 512);

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(fitText(ctx, `LOC: ${drawer}  •  ${price}`, 540), 300, 554);

    return canvas.toDataURL('image/png');
  }

  if (labelSize === 'compact') {
    canvas.width = 800;
    canvas.height = 360;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 360);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 10, 780, 340);

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('VALDIR DISCOS', 28, 44);

    ctx.fillRect(320, 20, 185, 32);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, barcode, 170), 412, 42);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(28, 62);
    ctx.lineTo(772, 62);
    ctx.stroke();

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(fitText(ctx, artist, 475), 28, 108);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(fitText(ctx, title, 475), 28, 144);

    const subInfo = [labelName, year, country].filter(Boolean).join(' • ');
    ctx.fillStyle = '#475569';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(fitText(ctx, subInfo, 475), 28, 178);

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(28, 205, 160, 44);
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(fitText(ctx, `LOC: ${drawer}`, 144), 36, 233);

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(198, 205, 128, 44);
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${mediaCond}/${sleeveCond}`, 262, 233);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#000000';
    ctx.fillRect(336, 205, 170, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, price, 156), 421, 234);
    ctx.textAlign = 'left';

    if (qrMode !== 'full') {
      drawCrispQRMatrix(ctx, payload, 524, 76, 248, 2);
    } else if (qrImg.width > 0) {
      ctx.drawImage(qrImg, 524, 76, 248, 248);
    }

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('VALDIR DISCOS • IDENTIFICAÇÃO FÍSICA', 28, 320);

    return canvas.toDataURL('image/png');
  }

  // Standard 960 x 540 px full tag
  canvas.width = 960;
  canvas.height = 540;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 960, 540);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, 936, 516);

  ctx.fillStyle = '#000000';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('VALDIR DISCOS', 36, 52);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('CATÁLOGO & CONTROLE DE ESTOQUE', 240, 52);

  ctx.fillStyle = '#000000';
  ctx.fillRect(684, 24, 240, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(fitText(ctx, barcode, 224), 804, 49);
  ctx.textAlign = 'left';

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(36, 75);
  ctx.lineTo(924, 75);
  ctx.stroke();

  ctx.fillStyle = '#000000';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.fillText(fitText(ctx, artist, 595), 36, 132);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(fitText(ctx, title, 595), 36, 178);

  const subInfo = [labelName, year, country].filter(Boolean).join(' • ');
  ctx.fillStyle = '#475569';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(fitText(ctx, subInfo, 595), 36, 220);

  if (catno) {
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(fitText(ctx, `CAT: ${catno}`, 595), 36, 254);
  }

  ctx.fillStyle = '#f1f5f9';
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.fillRect(36, 320, 180, 82);
  ctx.strokeRect(36, 320, 180, 82);
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('LOCALIZAÇÃO / GAVETA', 48, 345);
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(fitText(ctx, drawer, 156), 48, 382);

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(230, 320, 180, 82);
  ctx.strokeRect(230, 320, 180, 82);
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('DISCO / CAPA', 242, 345);
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(`${mediaCond} / ${sleeveCond}`, 242, 382);

  ctx.fillStyle = '#000000';
  ctx.fillRect(424, 320, 206, 82);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('PREÇO DE VENDA', 438, 345);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(fitText(ctx, price, 180), 438, 382);

  if (qrMode !== 'full') {
    drawCrispQRMatrix(ctx, payload, 650, 96, 274, 2);
  } else if (qrImg.width > 0) {
    ctx.drawImage(qrImg, 650, 96, 274, 274);
  }

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('APONTAR CÂMERA DO CAIXA', 787, 396);
  ctx.textAlign = 'left';

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(36, 460);
  ctx.lineTo(924, 460);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('VALDIR DISCOS • AVALIAÇÃO VISUAL PADRÃO GOLDMINE', 36, 492);

  return canvas.toDataURL('image/png');
}

/**
 * Generates an ultra-crisp pure 1-bit monochrome (black & white) thermal label
 * engineered specifically for 203dpi thermal printers (Elgin, Argox, Bematech, Zebra, Knup, Xprinter, etc.).
 * QR modules are drawn on exact integer pixels with generous quiet zone for instant mobile camera reads.
 */
export async function renderThermalTicketToCanvas(
  listing: {
    id?: string;
    barcode?: string;
    release: DiscogsRelease;
    condition?: ConditionSelection;
    pricing?: PricingConfig;
    drawer?: string;
    salesChannels?: SalesChannel[];
    promoActive?: boolean;
    promoPrice?: number;
  },
  format: ThermalFormatType = 'sticker-50x30',
  qrMode: QRCodeMode = 'compact'
): Promise<string> {
  const barcode = getCanonicalBarcode(listing);
  const artist = (listing.release.artist || 'ARTISTA').toUpperCase();
  const title = listing.release.title || 'Álbum';
  const drawer = (listing.drawer?.trim() || 'GERAL').toUpperCase();
  const mediaCond = listing.condition?.mediaCondition || 'VG+';
  const sleeveCond = listing.condition?.sleeveCondition || 'VG+';
  const priceNum = getListingSalePrice(listing);
  const price = formatBrlPrice(priceNum);
  const year = listing.release.year ? `${listing.release.year}` : '';
  const country = listing.release.country || '';
  const formatName = (listing.release.formats?.[0]?.name || 'LP').toUpperCase().slice(0, 10);

  // For thermal labels, 'full' would be unreadable on tiny paper -> fallback to 'compact'
  const effectiveMode: QRCodeMode = qrMode === 'full' ? 'compact' : qrMode;
  const payload = formatDiscQRCodePayload(listing, { mode: effectiveMode });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = false;

  // 1. ADESIVO 40x25mm (480x300 px @ ~300dpi equivalent)
  if (format === 'sticker-40x25') {
    canvas.width = 480;
    canvas.height = 300;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 480, 300);

    // Header bar
    ctx.fillStyle = '#000000';
    ctx.font = '900 18px sans-serif';
    ctx.fillText('VALDIR DISCOS', 14, 28);
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(fitText(ctx, barcode, 220), 466, 28);
    ctx.textAlign = 'left';

    ctx.fillRect(14, 36, 452, 3);

    // Big crisp QR on left (210px = ~17.5mm physical!)
    drawCrispQRMatrix(ctx, payload, 12, 48, 212, 2);

    // Right column info
    ctx.fillStyle = '#000000';
    ctx.font = '900 20px sans-serif';
    ctx.fillText(fitText(ctx, artist, 232), 232, 74);

    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(fitText(ctx, title, 232), 232, 102);

    ctx.font = 'bold 15px monospace';
    ctx.fillText(fitText(ctx, `LOC: ${drawer}`, 232), 232, 138);
    ctx.fillText(`M:${mediaCond} / C:${sleeveCond}`, 232, 166);

    // Bold black price badge
    ctx.fillRect(232, 188, 234, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 28px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, price, 218), 349, 225);
    ctx.textAlign = 'left';

    // Footer hint
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(effectiveMode === 'link' ? 'APONTE A CAMERA P/ VER E COMPRAR' : `SCAN NO CAIXA • ${barcode}`, 240, 282);
    ctx.textAlign = 'left';

    binarizeCanvasToThermal1Bit(canvas, 175);
    return canvas.toDataURL('image/png');
  }

  // 2. ADESIVO 50x30mm (600x360 px — most popular Brazilian thermal sticker!)
  if (format === 'sticker-50x30') {
    canvas.width = 600;
    canvas.height = 360;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 600, 360);

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 592, 352);

    // Header
    ctx.fillStyle = '#000000';
    ctx.font = '900 22px sans-serif';
    ctx.fillText('VALDIR DISCOS', 18, 36);

    ctx.fillRect(360, 12, 222, 32);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, barcode, 206), 471, 34);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#000000';
    ctx.fillRect(16, 50, 568, 3);

    // Huge crisp QR on left (246px = ~20.5mm physical!)
    drawCrispQRMatrix(ctx, payload, 16, 62, 246, 2);

    // Right column info
    ctx.fillStyle = '#000000';
    ctx.font = '900 24px sans-serif';
    ctx.fillText(fitText(ctx, artist, 304), 278, 92);

    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(fitText(ctx, title, 304), 278, 124);

    ctx.font = 'bold 15px sans-serif';
    const meta = [formatName, year].filter(Boolean).join(' • ');
    ctx.fillText(fitText(ctx, meta, 304), 278, 152);

    ctx.font = 'bold 19px monospace';
    ctx.fillText(fitText(ctx, `LOC: ${drawer}`, 304), 278, 188);
    ctx.fillText(`COND: ${mediaCond}/${sleeveCond}`, 278, 218);

    // Bold black price block
    ctx.fillRect(278, 238, 304, 62);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, price, 286), 430, 281);
    ctx.textAlign = 'left';

    // Footer barcode line
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      effectiveMode === 'link' ? 'LEIA O QR CODE COM A CAMERA' : `QR CAIXA • COD: ${barcode}`,
      300,
      336
    );
    ctx.textAlign = 'left';

    binarizeCanvasToThermal1Bit(canvas, 175);
    return canvas.toDataURL('image/png');
  }

  // 3. ADESIVO 60x40mm (720x480 px — large crisp LP sleeve label!)
  if (format === 'sticker-60x40') {
    canvas.width = 720;
    canvas.height = 480;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 720, 480);

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, 708, 468);

    // Header
    ctx.fillStyle = '#000000';
    ctx.font = '900 28px sans-serif';
    ctx.fillText('VALDIR DISCOS', 24, 46);

    ctx.fillRect(444, 16, 252, 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, barcode, 234), 570, 43);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#000000';
    ctx.fillRect(22, 66, 676, 4);

    // Big crisp QR on left (316px = ~26mm physical!)
    drawCrispQRMatrix(ctx, payload, 24, 84, 316, 2);

    // Right column info
    ctx.fillStyle = '#000000';
    ctx.font = '900 28px sans-serif';
    ctx.fillText(fitText(ctx, artist, 340), 358, 120);

    ctx.font = 'bold 23px sans-serif';
    ctx.fillText(fitText(ctx, title, 340), 358, 158);

    const sub = [formatName, year, country].filter(Boolean).join(' • ');
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(fitText(ctx, sub, 340), 358, 192);

    ctx.fillRect(358, 210, 336, 2);

    ctx.font = 'bold 22px monospace';
    ctx.fillText(fitText(ctx, `GAVETA: ${drawer}`, 358), 358, 248);
    ctx.fillText(`MÍDIA: ${mediaCond}  CAPA: ${sleeveCond}`, 358, 282);

    // Price Box
    ctx.fillRect(358, 308, 336, 78);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, price, 316), 526, 360);
    ctx.textAlign = 'left';

    // Footer bar
    ctx.fillStyle = '#000000';
    ctx.fillRect(22, 412, 676, 2);
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      effectiveMode === 'link'
        ? `APONTE A CAMERA P/ ABRIR • ${barcode}`
        : `LEITURA RAPIDA NO CAIXA • ${barcode}`,
      360,
      448
    );
    ctx.textAlign = 'left';

    binarizeCanvasToThermal1Bit(canvas, 175);
    return canvas.toDataURL('image/png');
  }

  // 4. ADESIVO 80x50mm (800x500 px — extra large showcase label!)
  if (format === 'sticker-80x50') {
    canvas.width = 800;
    canvas.height = 500;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 500);

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, 784, 484);

    // Header
    ctx.fillStyle = '#000000';
    ctx.font = '900 30px sans-serif';
    ctx.fillText('VALDIR DISCOS', 28, 50);

    ctx.fillRect(500, 18, 272, 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 21px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, barcode, 250), 636, 46);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#000000';
    ctx.fillRect(26, 72, 748, 4);

    drawCrispQRMatrix(ctx, payload, 28, 92, 326, 2);

    ctx.fillStyle = '#000000';
    ctx.font = '900 32px sans-serif';
    ctx.fillText(fitText(ctx, artist, 398), 374, 134);

    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(fitText(ctx, title, 398), 374, 176);

    const sub = [formatName, year, country, listing.release.label].filter(Boolean).join(' • ');
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(fitText(ctx, sub, 398), 374, 212);

    ctx.fillRect(374, 232, 396, 2);

    ctx.font = 'bold 24px monospace';
    ctx.fillText(fitText(ctx, `GAVETA: ${drawer}`, 374), 374, 274);
    ctx.fillText(`MÍDIA: ${mediaCond} • CAPA: ${sleeveCond}`, 374, 310);

    ctx.fillRect(374, 336, 396, 82);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, price, 372), 572, 392);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 17px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `AVALIAÇÃO VISUAL GOLDMINE • ${barcode}`,
      400,
      462
    );
    ctx.textAlign = 'left';

    binarizeCanvasToThermal1Bit(canvas, 175);
    return canvas.toDataURL('image/png');
  }

  // 5. BOBINA TÉRMICA 58mm (384x540 px)
  if (format === 'thermal-58mm') {
    canvas.width = 384;
    canvas.height = 540;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 384, 540);

    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';

    ctx.font = '900 24px sans-serif';
    ctx.fillText('VALDIR DISCOS', 192, 34);

    ctx.font = 'bold 15px monospace';
    ctx.fillText(fitText(ctx, barcode, 340), 192, 58);

    ctx.fillRect(16, 68, 352, 3);

    drawCrispQRMatrix(ctx, payload, 66, 80, 252, 2);

    ctx.fillStyle = '#000000';
    ctx.font = '900 20px sans-serif';
    ctx.fillText(fitText(ctx, artist, 350), 192, 362);

    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(fitText(ctx, title, 350), 192, 388);

    ctx.font = 'bold 16px monospace';
    ctx.fillText(fitText(ctx, `LOC: ${drawer} • ${mediaCond}/${sleeveCond}`, 350), 192, 418);

    ctx.fillRect(28, 434, 328, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px monospace';
    ctx.fillText(fitText(ctx, price, 304), 192, 472);

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('APONTAR CÂMERA DO CAIXA', 192, 514);
    ctx.textAlign = 'left';

    binarizeCanvasToThermal1Bit(canvas, 175);
    return canvas.toDataURL('image/png');
  }

  // 6. BOBINA TÉRMICA 80mm (576x680 px)
  canvas.width = 576;
  canvas.height = 680;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 576, 680);

  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';

  ctx.font = '900 32px sans-serif';
  ctx.fillText('VALDIR DISCOS', 288, 44);

  ctx.fillRect(148, 58, 280, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(fitText(ctx, barcode, 260), 288, 83);

  ctx.fillStyle = '#000000';
  ctx.fillRect(24, 108, 528, 3);

  drawCrispQRMatrix(ctx, payload, 128, 122, 320, 2);

  ctx.fillStyle = '#000000';
  ctx.font = '900 26px sans-serif';
  ctx.fillText(fitText(ctx, artist, 524), 288, 474);

  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(fitText(ctx, title, 524), 288, 506);

  const sub = [formatName, year, country, listing.release.label].filter(Boolean).join(' • ');
  if (sub) {
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(fitText(ctx, sub, 524), 288, 534);
  }

  ctx.font = 'bold 20px monospace';
  ctx.fillText(fitText(ctx, `GAVETA: ${drawer} • ${mediaCond}/${sleeveCond}`, 524), 288, 566);

  ctx.fillRect(56, 584, 464, 58);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px monospace';
  ctx.fillText(fitText(ctx, price, 438), 288, 624);

  ctx.fillStyle = '#000000';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('LEITURA RÁPIDA NO CAIXA • AVALIAÇÃO VISUAL GOLDMINE', 288, 662);
  ctx.textAlign = 'left';

  binarizeCanvasToThermal1Bit(canvas, 175);
  return canvas.toDataURL('image/png');
}
