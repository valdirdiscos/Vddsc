/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  QrCode, Printer, Download, Copy, Check, X, Disc,
  Sliders, FileText, Zap, Smartphone
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { DiscogsRelease, ConditionSelection, PricingConfig, SavedLabel } from '../types';
import {
  formatDiscQRCodePayload,
  generateDiscQRCode,
  renderDiscLabelToCanvas,
  getCanonicalBarcode,
  getListingSalePrice,
  formatBrlPrice,
  printImagesWithoutPopup,
  QRCodeMode
} from '../utils/qrcode';
import { exportThermalTicketToPdf, exportElementToPdf } from '../utils/pdfExport';

interface DiscQRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  listing: {
    id?: string;
    barcode?: string;
    release: DiscogsRelease;
    condition?: ConditionSelection;
    pricing?: PricingConfig;
    drawer?: string;
    createdAt?: string;
    promoActive?: boolean;
    promoPrice?: number;
  } | null;
  onSaveLabel?: (label: SavedLabel) => void;
  onOpenThermalPrint?: () => void;
}

export const DiscQRCodeModal: React.FC<DiscQRCodeModalProps> = ({
  isOpen,
  onClose,
  listing,
  onSaveLabel,
  onOpenThermalPrint
}) => {
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [qrMode, setQrMode] = useState<QRCodeMode>('compact');
  const [labelSize, setLabelSize] = useState<'standard' | 'compact' | 'minimal'>('standard');
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isPdfDownloading, setIsPdfDownloading] = useState(false);
  const labelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen || !listing) return;
    const payload = formatDiscQRCodePayload(listing, { mode: qrMode });
    generateDiscQRCode(payload, {
      width: 360,
      margin: 2,
      color: { dark: '#000000', light: '#ffffff' }
    }).then(url => setQrCodeUrl(url));
  }, [isOpen, listing, qrMode]);

  if (!isOpen || !listing) return null;

  const payloadText = formatDiscQRCodePayload(listing, { mode: qrMode });
  const barcode = getCanonicalBarcode(listing);
  const drawerLoc = listing.drawer?.trim() || 'GERAL';
  const mediaGrade = listing.condition?.mediaCondition || 'VG+';
  const sleeveGrade = listing.condition?.sleeveCondition || 'VG+';
  const priceNum = getListingSalePrice(listing);
  const priceVal = formatBrlPrice(priceNum);

  const recordSavedLabel = () => {
    if (!onSaveLabel || !listing) return;
    const labelObj: SavedLabel = {
      id: `lbl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      listingId: listing.id,
      barcode,
      artist: listing.release.artist || 'Artista',
      title: listing.release.title || 'Álbum',
      label: listing.release.label,
      catno: listing.release.catno,
      year: listing.release.year,
      country: listing.release.country,
      mediaCondition: mediaGrade,
      sleeveCondition: sleeveGrade,
      price: priceNum,
      drawer: listing.drawer,
      format: 'disc-card-qr',
      copies: 1,
      createdAt: new Date().toISOString(),
      printedAt: new Date().toISOString(),
      qrPayload: payloadText
    };
    onSaveLabel(labelObj);
  };

  const handleCopyPayload = () => {
    navigator.clipboard.writeText(payloadText);
    setCopiedPayload(true);
    setTimeout(() => setCopiedPayload(false), 2000);
  };

  const handleDownloadPdf = async () => {
    setIsPdfDownloading(true);
    try {
      const dataUrl = await renderDiscLabelToCanvas(listing, labelSize, qrCodeUrl, qrMode);
      if (!dataUrl) throw new Error('Falha ao renderizar etiqueta');
      recordSavedLabel();
      const safeArtist = (listing.release.artist || 'artista').toLowerCase().replace(/[^a-z0-9]/g, '-');
      const safeTitle = (listing.release.title || 'album').toLowerCase().replace(/[^a-z0-9]/g, '-');
      const filename = `etiqueta-valdir-discos-${barcode}-${safeArtist}-${safeTitle}.pdf`;

      if (labelRef.current) {
        await exportElementToPdf(labelRef.current, { filename, pdfFormat: 'label-exact', pixelRatio: 3 });
      } else {
        await exportThermalTicketToPdf(dataUrl, { format: 'sticker-60x40', filename });
      }
    } catch (err) {
      console.error('Erro ao exportar PDF da etiqueta:', err);
    } finally {
      setIsPdfDownloading(false);
    }
  };

  const handleDownloadLabel = async () => {
    setIsDownloading(true);
    try {
      const dataUrl = await renderDiscLabelToCanvas(listing, labelSize, qrCodeUrl, qrMode);
      if (!dataUrl) throw new Error('Falha ao renderizar etiqueta');
      recordSavedLabel();
      const link = document.createElement('a');
      const safeArtist = (listing.release.artist || 'artista').toLowerCase().replace(/[^a-z0-9]/g, '-');
      link.download = `etiqueta-valdir-discos-${barcode}-${safeArtist}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error('Erro ao gerar imagem da etiqueta:', err);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDownloadQR = () => {
    if (!qrCodeUrl) return;
    recordSavedLabel();
    const link = document.createElement('a');
    link.download = `qrcode-${barcode}.png`;
    link.href = qrCodeUrl;
    link.click();
  };

  const handlePrint = async () => {
    const dataUrl = await renderDiscLabelToCanvas(listing, labelSize, qrCodeUrl, qrMode);
    if (!dataUrl) return;
    recordSavedLabel();
    const dims = labelSize === 'minimal' ? { widthMm: 50, heightMm: 50 } : labelSize === 'compact' ? { widthMm: 80, heightMm: 36 } : { widthMm: 96, heightMm: 54 };
    await printImagesWithoutPopup([dataUrl], {
      ...dims,
      title: `QR ${barcode} - ${listing.release.artist}`
    });
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.6 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm cursor-pointer"
        />

        <motion.div
          initial={{ scale: 0.95, y: 15, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          exit={{ scale: 0.95, y: 15, opacity: 0 }}
          className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col z-10 max-h-[92vh]"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
                <QrCode className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-black tracking-wide flex items-center gap-2">
                  QR Code do Disco
                  <span className="text-[10px] font-mono bg-indigo-500/30 text-indigo-200 font-bold px-2 py-0.5 rounded-full border border-indigo-400/20">
                    {barcode}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-300 font-medium line-clamp-1">
                  {listing.release.artist} — {listing.release.title}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-white/10 rounded-xl transition-all cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
            {/* Mode & Size */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-1.5 flex-wrap">
                <Sliders className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                <div className="inline-flex bg-white border border-slate-200 rounded-xl p-0.5 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setQrMode('compact')}
                    className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer flex items-center gap-1 ${
                      qrMode === 'compact' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Zap className="h-3 w-3" /> Rápido
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrMode('link')}
                    className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer flex items-center gap-1 ${
                      qrMode === 'link' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Smartphone className="h-3 w-3" /> Link Câmera
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrMode('full')}
                    className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                      qrMode === 'full' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Ficha
                  </button>
                </div>
              </div>

              <div className="inline-flex bg-white border border-slate-200 rounded-xl p-0.5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setLabelSize('standard')}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                    labelSize === 'standard' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Completa
                </button>
                <button
                  type="button"
                  onClick={() => setLabelSize('compact')}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                    labelSize === 'compact' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Compacta
                </button>
                <button
                  type="button"
                  onClick={() => setLabelSize('minimal')}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                    labelSize === 'minimal' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Só QR
                </button>
              </div>
            </div>

            {/* Label Preview */}
            <div className="flex justify-center">
              <div
                ref={labelRef}
                id="printable-disc-label"
                className={`bg-white border-2 border-slate-900 rounded-2xl p-4 shadow-md text-slate-900 select-none ${
                  labelSize === 'standard' ? 'w-full max-w-[480px]' : labelSize === 'compact' ? 'w-full max-w-[360px]' : 'w-full max-w-[260px]'
                }`}
              >
                <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2 mb-3">
                  <div className="flex items-center gap-1.5">
                    <Disc className="h-4 w-4 text-slate-900" />
                    <span className="font-black text-xs uppercase tracking-wider">VALDIR DISCOS</span>
                  </div>
                  <span className="font-mono text-[10px] font-bold bg-slate-900 text-white px-2 py-0.5 rounded">
                    {barcode}
                  </span>
                </div>

                {labelSize === 'minimal' ? (
                  <div className="flex flex-col items-center justify-center p-2 text-center">
                    {qrCodeUrl ? (
                      <img src={qrCodeUrl} alt="QR Code" className="w-44 h-44 object-contain" style={{ imageRendering: 'pixelated' }} />
                    ) : (
                      <div className="w-44 h-44 bg-slate-100 animate-pulse rounded-lg" />
                    )}
                    <p className="text-xs font-black mt-2 truncate max-w-[220px]">{listing.release.artist}</p>
                    <p className="text-[10px] text-slate-600 truncate max-w-[220px]">{listing.release.title}</p>
                    <div className="mt-1.5 flex items-center gap-2 text-[10px] font-bold">
                      <span className="bg-slate-100 px-2 py-0.5 rounded font-mono">LOC: {drawerLoc}</span>
                      <span className="bg-slate-900 text-white px-2 py-0.5 rounded font-mono">{priceVal}</span>
                    </div>
                  </div>
                ) : labelSize === 'compact' ? (
                  <div className="flex items-center gap-3">
                    <div className="flex-1 space-y-1 min-w-0">
                      <p className="text-xs font-black text-slate-900 truncate uppercase">{listing.release.artist}</p>
                      <p className="text-[11px] font-bold text-slate-700 truncate">{listing.release.title}</p>
                      <div className="flex items-center gap-1.5 text-[9px] pt-1">
                        <span className="bg-slate-900 text-white font-bold px-1.5 py-0.5 rounded font-mono">LOC: {drawerLoc}</span>
                        <span className="bg-slate-100 font-bold px-1.5 py-0.5 rounded border border-slate-300 font-mono">{mediaGrade}/{sleeveGrade}</span>
                      </div>
                      <p className="text-xs font-black text-slate-900 pt-0.5 font-mono">{priceVal}</p>
                    </div>
                    <div className="shrink-0">
                      {qrCodeUrl ? (
                        <img src={qrCodeUrl} alt="QR Code" className="w-24 h-24 object-contain" style={{ imageRendering: 'pixelated' }} />
                      ) : (
                        <div className="w-24 h-24 bg-slate-100 animate-pulse rounded-lg" />
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex gap-3.5 items-start">
                      <div className="flex-1 min-w-0 space-y-1">
                        <p className="text-sm font-black text-slate-900 uppercase leading-snug">{listing.release.artist}</p>
                        <p className="text-xs font-bold text-slate-700 leading-snug">{listing.release.title}</p>
                        <p className="text-[10px] text-slate-500 font-medium">
                          {[listing.release.label, listing.release.year, listing.release.country].filter(Boolean).join(' • ')}
                        </p>
                        {listing.release.catno && (
                          <p className="text-[9px] font-mono text-slate-400 font-bold">CAT: {listing.release.catno}</p>
                        )}
                      </div>
                      <div className="shrink-0 text-center flex flex-col items-center">
                        {qrCodeUrl ? (
                          <img src={qrCodeUrl} alt="QR Code" className="w-28 h-28 object-contain" style={{ imageRendering: 'pixelated' }} />
                        ) : (
                          <div className="w-28 h-28 bg-slate-100 animate-pulse rounded-lg" />
                        )}
                        <span className="text-[8px] font-bold text-slate-500 uppercase mt-0.5">SCAN NO CAIXA</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200 grid grid-cols-3 gap-2 text-center text-[10px]">
                      <div className="bg-slate-100 border border-slate-200 rounded-lg p-1">
                        <span className="text-[8px] text-slate-500 font-bold uppercase block">Gaveta</span>
                        <strong className="text-slate-900 font-black truncate block uppercase font-mono">{drawerLoc}</strong>
                      </div>
                      <div className="bg-slate-100 border border-slate-200 rounded-lg p-1">
                        <span className="text-[8px] text-slate-500 font-bold uppercase block">Disco/Capa</span>
                        <strong className="text-slate-900 font-black block font-mono">{mediaGrade}/{sleeveGrade}</strong>
                      </div>
                      <div className="bg-slate-900 text-white rounded-lg p-1">
                        <span className="text-[8px] text-slate-300 font-bold uppercase block">Preço</span>
                        <strong className="text-white font-black block font-mono">{priceVal}</strong>
                      </div>
                    </div>
                  </div>
                )}

                <div className="text-[7px] text-slate-400 text-center font-bold uppercase mt-2 tracking-wider">
                  Valdir Discos • Avaliação Visual Padrão Goldmine
                </div>
              </div>
            </div>

            {/* Encoded Payload */}
            <div className="bg-slate-900 text-slate-200 rounded-2xl p-3.5 space-y-1.5 text-xs font-mono">
              <div className="flex items-center justify-between text-slate-400 text-[10px] uppercase font-sans font-bold">
                <span className="flex items-center gap-1.5">
                  <QrCode className="h-3.5 w-3.5 text-indigo-400" />
                  Código Gravado no QR ({qrMode.toUpperCase()})
                </span>
                <button
                  type="button"
                  onClick={handleCopyPayload}
                  className="hover:text-white flex items-center gap-1 text-indigo-300 cursor-pointer"
                >
                  {copiedPayload ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedPayload ? 'Copiado!' : 'Copiar'}
                </button>
              </div>
              <pre className="text-[11px] leading-relaxed text-slate-300 whitespace-pre-wrap break-all bg-slate-950 p-2 rounded-xl max-h-24 overflow-y-auto border border-slate-800">
                {payloadText}
              </pre>
            </div>
          </div>

          {/* Footer */}
          <div className="p-3.5 sm:p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap gap-2 items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold rounded-xl cursor-pointer"
              >
                Fechar
              </button>
              {onOpenThermalPrint && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenThermalPrint();
                  }}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Etiqueta Térmica
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={handleDownloadQR}
                className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-xl flex items-center gap-1 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-indigo-600" />
                QR PNG
              </button>

              <button
                type="button"
                onClick={handleDownloadLabel}
                disabled={isDownloading}
                className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-xl flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-slate-700" />
                {isDownloading ? '...' : 'Etiqueta PNG'}
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={isPdfDownloading}
                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5 text-indigo-200" />
                {isPdfDownloading ? '...' : 'PDF'}
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="h-4 w-4 text-emerald-400" />
                Imprimir
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
