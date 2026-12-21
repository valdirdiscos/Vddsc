/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  Printer, Download, X, Check, Copy, Sliders,
  RefreshCw, FileText, Layers, QrCode, Smartphone, Zap, CheckCircle2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { DiscogsRelease, ConditionSelection, PricingConfig, SalesChannel, SavedLabel, LabelFormatType } from '../types';
import {
  formatDiscQRCodePayload,
  renderThermalTicketToCanvas,
  getSalesChannelMeta,
  getCanonicalBarcode,
  getListingSalePrice,
  formatBrlPrice,
  getThermalFormatDimensionsMm,
  printImagesWithoutPopup,
  ThermalFormatType,
  QRCodeMode
} from '../utils/qrcode';
import { exportThermalTicketToPdf } from '../utils/pdfExport';

interface ThermalPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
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
  } | null;
  onSaveLabel?: (label: SavedLabel) => void;
  initialFormat?: LabelFormatType;
}

const THERMAL_FORMATS: ThermalFormatType[] = [
  'sticker-50x30',
  'sticker-60x40',
  'sticker-40x25',
  'sticker-80x50',
  'thermal-58mm',
  'thermal-80mm'
];

function resolveInitialThermalFormat(fmt?: LabelFormatType | string): ThermalFormatType {
  if (
    fmt === 'thermal-58mm' ||
    fmt === 'thermal-80mm' ||
    fmt === 'sticker-40x25' ||
    fmt === 'sticker-50x30' ||
    fmt === 'sticker-60x40' ||
    fmt === 'sticker-80x50'
  ) {
    return fmt;
  }
  return 'sticker-50x30';
}

export const ThermalPrintModal: React.FC<ThermalPrintModalProps> = ({
  isOpen,
  onClose,
  listing,
  onSaveLabel,
  initialFormat = 'sticker-50x30'
}) => {
  const [thermalFormat, setThermalFormat] = useState<ThermalFormatType>(resolveInitialThermalFormat(initialFormat));
  const [qrMode, setQrMode] = useState<QRCodeMode>('compact');
  const [ticketImage, setTicketImage] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [printCopies, setPrintCopies] = useState<number>(1);
  const [isPdfGenerating, setIsPdfGenerating] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setThermalFormat(resolveInitialThermalFormat(initialFormat));
      setPrintNotice(null);
    }
  }, [isOpen, initialFormat]);

  useEffect(() => {
    if (!isOpen || !listing) return;

    let active = true;
    const generatePreview = async () => {
      setIsGenerating(true);
      try {
        const canvasData = await renderThermalTicketToCanvas(listing, thermalFormat, qrMode);
        if (active) setTicketImage(canvasData);
      } catch (e) {
        console.error('Erro gerando ticket térmico:', e);
      } finally {
        if (active) setIsGenerating(false);
      }
    };

    generatePreview();
    return () => { active = false; };
  }, [isOpen, listing, thermalFormat, qrMode]);

  if (!isOpen || !listing) return null;

  const barcode = getCanonicalBarcode(listing);
  const artist = (listing.release.artist || 'ARTISTA').toUpperCase();
  const title = listing.release.title || 'Álbum';
  const drawer = (listing.drawer?.trim() || 'GERAL').toUpperCase();
  const mediaCond = listing.condition?.mediaCondition || 'VG+';
  const sleeveCond = listing.condition?.sleeveCondition || 'VG+';
  const priceNum = getListingSalePrice(listing);
  const price = formatBrlPrice(priceNum);
  const channels = listing.salesChannels || ['physical_store', 'online_store', 'shopee', 'mercadolivre'];
  const qrPayload = formatDiscQRCodePayload(listing, { mode: qrMode });
  const dims = getThermalFormatDimensionsMm(thermalFormat);

  const recordSavedLabel = () => {
    if (!onSaveLabel || !listing) return;
    const labelObj: SavedLabel = {
      id: `lbl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      listingId: listing.id,
      barcode,
      artist: listing.release.artist || 'Artista Desconhecido',
      title: listing.release.title || 'Álbum',
      label: listing.release.label,
      catno: listing.release.catno,
      year: listing.release.year,
      country: listing.release.country,
      mediaCondition: mediaCond,
      sleeveCondition: sleeveCond,
      price: priceNum,
      drawer: listing.drawer,
      format: thermalFormat,
      copies: printCopies || 1,
      createdAt: new Date().toISOString(),
      printedAt: new Date().toISOString(),
      qrPayload
    };
    onSaveLabel(labelObj);
  };

  const handlePrint = async () => {
    if (!ticketImage) return;
    recordSavedLabel();
    setIsPrinting(true);
    setPrintNotice(null);
    try {
      const copiesArray = Array.from({ length: Math.max(1, printCopies) }, () => ticketImage);
      const ok = await printImagesWithoutPopup(copiesArray, {
        widthMm: dims.widthMm,
        heightMm: dims.heightMm,
        title: `Etiqueta ${barcode} - ${artist}`
      });
      if (ok) {
        setPrintNotice(`Impressão enviada (${printCopies}x ${dims.label}). Selecione sua impressora térmica e ajuste margem = 0 / escala = 100%.`);
      } else {
        setPrintNotice('Não foi possível abrir o diálogo de impressão. Use "Salvar PDF (Etiqueta)" para imprimir direto.');
      }
    } finally {
      setIsPrinting(false);
    }
  };

  const handleDownloadPdf = async (mode: 'exact' | 'a4') => {
    if (!ticketImage) return;
    recordSavedLabel();
    setIsPdfGenerating(true);
    try {
      const safeArtist = (listing.release.artist || 'artista').toLowerCase().replace(/[^a-z0-9]/g, '-');
      const filename = mode === 'a4'
        ? `etiquetas-a4-${barcode}-${safeArtist}.pdf`
        : `etiqueta-termica-${thermalFormat}-${barcode}-${safeArtist}.pdf`;

      await exportThermalTicketToPdf(ticketImage, {
        format: mode === 'a4' ? 'a4-sheet' : thermalFormat,
        copies: printCopies,
        filename
      });
      setPrintNotice(`PDF salvo (${filename}).`);
    } catch (err) {
      console.error('Erro ao gerar PDF da etiqueta:', err);
      setPrintNotice('Erro ao gerar o arquivo PDF.');
    } finally {
      setIsPdfGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!ticketImage) return;
    recordSavedLabel();
    const link = document.createElement('a');
    const safeArtist = (listing.release.artist || 'artista').toLowerCase().replace(/[^a-z0-9]/g, '-');
    link.download = `etiqueta-termica-${thermalFormat}-${barcode}-${safeArtist}.png`;
    link.href = ticketImage;
    link.click();
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(barcode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden my-4"
        >
          {/* Header */}
          <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-2xl border border-emerald-500/30">
                <Printer className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2 flex-wrap">
                  Impressão Térmica de Etiqueta QR
                  <span className="text-[10px] bg-emerald-500/30 text-emerald-300 font-bold px-2 py-0.5 rounded-full border border-emerald-400/40">
                    1-Bit Alta Nitidez
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  QR Code otimizado para leitura instantânea no caixa após impressão térmica
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-all cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 max-h-[85vh] overflow-y-auto">
            {/* Left Column: Controls */}
            <div className="lg:col-span-5 space-y-4">
              {/* Product summary */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Código Único</span>
                  <button
                    onClick={handleCopyCode}
                    className="text-[10px] font-mono font-bold bg-slate-900 text-white px-2.5 py-0.5 rounded-lg flex items-center gap-1 cursor-pointer hover:bg-slate-800"
                  >
                    {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    {barcode}
                  </button>
                </div>
                <h4 className="text-sm font-black text-slate-900 line-clamp-1">{artist}</h4>
                <p className="text-xs text-slate-600 font-medium line-clamp-1">{title}</p>
                <div className="flex items-center gap-1.5 pt-1 flex-wrap">
                  <span className="text-[10px] font-mono font-bold bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-md">
                    LOC: {drawer}
                  </span>
                  <span className="text-[10px] font-mono font-bold bg-slate-200 text-slate-800 px-2 py-0.5 rounded-md">
                    {mediaCond}/{sleeveCond}
                  </span>
                  <span className="text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md">
                    {price}
                  </span>
                </div>
              </div>

              {/* QR Payload Mode */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <QrCode className="h-3.5 w-3.5 text-emerald-600" />
                  Tipo de QR Code:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setQrMode('compact')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      qrMode === 'compact'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-black flex items-center gap-1">
                      <Zap className="h-3 w-3 text-emerald-600" />
                      Ultra-Rápido
                    </div>
                    <div className="text-[10px] text-slate-500">Quadrados maiores p/ caixa</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrMode('link')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      qrMode === 'link'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-950 ring-1 ring-indigo-500'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-black flex items-center gap-1">
                      <Smartphone className="h-3 w-3 text-indigo-600" />
                      Link Direto
                    </div>
                    <div className="text-[10px] text-slate-500">Abre na câmera nativa</div>
                  </button>
                </div>
              </div>

              {/* Format Presets */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Sliders className="h-3.5 w-3.5 text-indigo-600" />
                  Tamanho da Etiqueta / Bobina:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {THERMAL_FORMATS.map((fmt) => {
                    const info = getThermalFormatDimensionsMm(fmt);
                    const active = thermalFormat === fmt;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setThermalFormat(fmt)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'border-indigo-600 bg-indigo-50/80 text-indigo-950 shadow-sm ring-1 ring-indigo-500'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-black">{info.label}</div>
                        <div className="text-[10px] text-slate-500 line-clamp-1">{info.subtitle}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Copies */}
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-xs font-bold text-slate-700">Cópias:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPrintCopies(Math.max(1, printCopies - 1))}
                    className="h-7 w-7 rounded-lg bg-white border border-slate-300 font-bold text-slate-700 flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="font-mono font-bold text-sm text-slate-900 w-6 text-center">{printCopies}</span>
                  <button
                    type="button"
                    onClick={() => setPrintCopies(Math.min(50, printCopies + 1))}
                    className="h-7 w-7 rounded-lg bg-white border border-slate-300 font-bold text-slate-700 flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Channels */}
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold text-slate-500 uppercase mr-1">Canais:</span>
                {channels.map(c => {
                  const meta = getSalesChannelMeta(c);
                  return (
                    <span key={c} className={`text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeColor}`}>
                      {meta.shortName}
                    </span>
                  );
                })}
              </div>

              {/* Notice */}
              {printNotice && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] font-semibold text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{printNotice}</span>
                </div>
              )}

              {/* Actions */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={isGenerating || isPrinting || !ticketImage}
                  className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-200"
                >
                  <Printer className="h-5 w-5" />
                  <span>{isPrinting ? 'Preparando...' : `Imprimir na Térmica (${printCopies}x)`}</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf('exact')}
                    disabled={isGenerating || !ticketImage || isPdfGenerating}
                    className="py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <FileText className="h-4 w-4 text-indigo-200" />
                    <span>{isPdfGenerating ? 'Gerando...' : 'PDF Etiqueta'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadPdf('a4')}
                    disabled={isGenerating || !ticketImage || isPdfGenerating}
                    className="py-2.5 px-3 bg-indigo-900 hover:bg-indigo-950 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Layers className="h-4 w-4 text-indigo-300" />
                    <span>PDF Folha A4</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={isGenerating || !ticketImage}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Baixar PNG (1-Bit)</span>
                </button>
              </div>
            </div>

            {/* Right Column: Live 1-Bit Preview */}
            <div className="lg:col-span-7 flex flex-col items-center justify-center bg-slate-100/80 rounded-2xl p-5 border border-slate-200 min-h-[380px]">
              <div className="text-center mb-3 space-y-0.5">
                <span className="text-xs font-black text-slate-600 uppercase tracking-wider block">
                  Prévia Real • {dims.label}
                </span>
                <span className="text-[10px] font-mono text-slate-500 break-all block">
                  QR: {qrPayload}
                </span>
              </div>

              <div className="relative max-w-md w-full flex justify-center">
                {isGenerating ? (
                  <div className="flex flex-col items-center justify-center p-12 space-y-3">
                    <RefreshCw className="h-8 w-8 text-indigo-600 animate-spin" />
                    <span className="text-xs font-bold text-slate-500">Renderizando etiqueta 1-bit...</span>
                  </div>
                ) : ticketImage ? (
                  <div className="bg-white p-3 rounded-2xl shadow-xl border border-slate-300 max-h-[460px] overflow-y-auto">
                    <img
                      src={ticketImage}
                      alt="Etiqueta Térmica"
                      className="w-full h-auto object-contain rounded border border-slate-200"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  </div>
                ) : (
                  <div className="text-slate-400 text-xs">Nenhuma visualização disponível</div>
                )}
              </div>

              <p className="text-[11px] text-slate-500 text-center mt-4 max-w-md">
                Impressão em pixels 100% pretos e brancos (sem cinza) com zona de silêncio ampliada para leitura rápida pelo celular no caixa.
              </p>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
