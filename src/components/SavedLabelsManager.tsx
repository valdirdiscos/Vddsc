/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Tag, Search, Printer, Download, Trash2, ShoppingBag,
  FileText, Calendar, QrCode, CheckCircle2, AlertCircle
} from 'lucide-react';
import { SavedLabel, SavedListing, LabelFormatType } from '../types';
import { exportBatchListingsToPdf, exportThermalTicketToPdf } from '../utils/pdfExport';
import {
  renderThermalTicketToCanvas,
  renderDiscLabelToCanvas,
  printImagesWithoutPopup,
  getThermalFormatDimensionsMm,
  ThermalFormatType
} from '../utils/qrcode';

interface SavedLabelsManagerProps {
  savedLabels?: SavedLabel[];
  labels?: SavedLabel[];
  savedListings?: SavedListing[];
  listings?: SavedListing[];
  onAddToCart: (listing: SavedListing, customPrice?: number) => void;
  onOpenThermalPrint?: (listing: SavedListing, initialFormat?: LabelFormatType) => void;
  onPrintLabel?: (listing: SavedListing, initialFormat?: LabelFormatType) => void;
  onDeleteLabel: (labelId: string) => void;
  onClearAllLabels?: () => void;
  onClearAll?: () => void;
  onOpenScanner?: () => void;
}

export const SavedLabelsManager: React.FC<SavedLabelsManagerProps> = ({
  savedLabels = [],
  labels = [],
  savedListings = [],
  listings = [],
  onAddToCart,
  onOpenThermalPrint,
  onPrintLabel,
  onDeleteLabel,
  onOpenScanner
}) => {
  const activeLabels = savedLabels.length > 0 ? savedLabels : labels;
  const activeListings = savedListings.length > 0 ? savedListings : listings;
  const handlePrintModal = onOpenThermalPrint || onPrintLabel || (() => {});

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFormat, setSelectedFormat] = useState<string>('all');
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([]);
  const [isExportingBatch, setIsExportingBatch] = useState(false);
  const [isPrintingBatch, setIsPrintingBatch] = useState(false);
  const [batchThermalFormat, setBatchThermalFormat] = useState<ThermalFormatType>('sticker-50x30');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const filteredLabels = (activeLabels || []).filter((lbl) => {
    if (!lbl) return false;
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      (lbl.artist || '').toLowerCase().includes(q) ||
      (lbl.title || '').toLowerCase().includes(q) ||
      (lbl.barcode || '').toLowerCase().includes(q) ||
      (lbl.drawer || '').toLowerCase().includes(q);
    const matchesFormat = selectedFormat === 'all' || lbl.format === selectedFormat;
    return matchesSearch && matchesFormat;
  });

  const handleToggleSelect = (id: string) => {
    setSelectedLabelIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  };

  const handleSelectAll = () => {
    if (selectedLabelIds.length === filteredLabels.length) setSelectedLabelIds([]);
    else setSelectedLabelIds(filteredLabels.map(l => l.id));
  };

  const getListingForLabel = (lbl: SavedLabel): SavedListing | undefined => {
    if (!activeListings) return undefined;
    if (lbl.listingId) {
      const found = activeListings.find(l => l.id === lbl.listingId);
      if (found) return found;
    }
    return activeListings.find(l =>
      (l.barcode && lbl.barcode && l.barcode.toUpperCase() === lbl.barcode.toUpperCase()) ||
      (l.release?.artist && lbl.artist && l.release.artist.toLowerCase() === lbl.artist.toLowerCase() &&
        l.release?.title && lbl.title && l.release.title.toLowerCase() === lbl.title.toLowerCase())
    );
  };

  const buildFallbackListing = (lbl: SavedLabel): SavedListing => ({
    id: lbl.listingId || `list_${Date.now()}`,
    barcode: lbl.barcode,
    createdAt: lbl.createdAt,
    drawer: lbl.drawer,
    release: {
      id: 0,
      title: lbl.title,
      artist: lbl.artist,
      year: Number(lbl.year) || 0,
      country: lbl.country,
      label: lbl.label || '',
      catno: lbl.catno || '',
      genres: [],
      styles: [],
      tracklist: [],
      formats: [],
      coverImage: lbl.coverImage || ''
    },
    condition: {
      mediaCondition: lbl.mediaCondition || 'VG+',
      mediaDetails: '',
      sleeveCondition: lbl.sleeveCondition || 'VG+',
      sleeveDetails: ''
    },
    pricing: {
      basePriceBrl: lbl.price,
      exchangeRate: 5.6,
      useExchange: false,
      shopeeCommissionPercent: 14,
      shopeeFixedFee: 4,
      packagingCost: 3,
      profitMarginPercent: 30,
      directPrice: lbl.price
    },
    shopee: {
      title: `${lbl.artist} - ${lbl.title}`,
      description: '',
      suggestedPrice: lbl.price,
      hashtags: []
    }
  });

  const handleDownloadSinglePdf = async (lbl: SavedLabel) => {
    try {
      const listing = getListingForLabel(lbl) || buildFallbackListing(lbl);
      const safeFormat: ThermalFormatType =
        lbl.format === 'thermal-58mm' ||
        lbl.format === 'thermal-80mm' ||
        lbl.format === 'sticker-40x25' ||
        lbl.format === 'sticker-50x30' ||
        lbl.format === 'sticker-60x40' ||
        lbl.format === 'sticker-80x50'
          ? lbl.format
          : 'sticker-50x30';

      const dataUrl =
        lbl.format === 'disc-card-qr'
          ? await renderDiscLabelToCanvas(listing, 'standard', undefined, 'compact')
          : await renderThermalTicketToCanvas(listing, safeFormat, 'compact');

      await exportThermalTicketToPdf(dataUrl, {
        format: lbl.format === 'disc-card-qr' ? 'sticker-60x40' : lbl.format === 'a4-sheet' ? 'a4-sheet' : safeFormat,
        copies: lbl.copies || 1,
        filename: `etiqueta-${lbl.barcode}-${(lbl.artist || '').replace(/\s+/g, '_')}.pdf`
      });
      showNotice('ok', `PDF da etiqueta ${lbl.barcode} gerado.`);
    } catch (err) {
      console.error('Erro gerando PDF da etiqueta:', err);
      showNotice('err', 'Erro ao gerar PDF da etiqueta.');
    }
  };

  const handleReprintSelectedThermal = async () => {
    if (selectedLabelIds.length === 0) return;
    setIsPrintingBatch(true);
    try {
      const images: string[] = [];
      for (const id of selectedLabelIds) {
        const lbl = activeLabels.find(l => l.id === id);
        if (!lbl) continue;
        const listing = getListingForLabel(lbl) || buildFallbackListing(lbl);
        const img = await renderThermalTicketToCanvas(listing, batchThermalFormat, 'compact');
        if (img) images.push(img);
      }
      if (images.length === 0) {
        showNotice('err', 'Nenhuma etiqueta válida selecionada.');
        return;
      }
      const dims = getThermalFormatDimensionsMm(batchThermalFormat);
      const ok = await printImagesWithoutPopup(images, {
        widthMm: dims.widthMm,
        heightMm: dims.heightMm,
        title: `Reimpressão Térmica (${images.length})`
      });
      showNotice(
        ok ? 'ok' : 'err',
        ok ? `${images.length} etiqueta(s) enviadas para impressão térmica (${dims.label}).` : 'Impressão bloqueada. Tente exportar PDF.'
      );
    } finally {
      setIsPrintingBatch(false);
    }
  };

  const handleExportSelectedToA4Pdf = async () => {
    if (selectedLabelIds.length === 0) return;
    setIsExportingBatch(true);
    try {
      const itemsToExport: Array<{
        imageDataUrl?: string;
        artist: string;
        title: string;
        barcode: string;
      }> = [];

      for (const id of selectedLabelIds) {
        const lbl = activeLabels.find(l => l.id === id);
        if (!lbl) continue;
        const listing = getListingForLabel(lbl) || buildFallbackListing(lbl);
        const imgUrl = await renderThermalTicketToCanvas(listing, 'sticker-60x40', 'compact');
        if (imgUrl) {
          itemsToExport.push({
            imageDataUrl: imgUrl,
            artist: lbl.artist,
            title: lbl.title,
            barcode: lbl.barcode
          });
        }
      }

      if (itemsToExport.length === 0) {
        showNotice('err', 'Nenhuma etiqueta válida selecionada.');
        return;
      }

      await exportBatchListingsToPdf(itemsToExport, {
        filename: `lote-etiquetas-valdir-${Date.now()}.pdf`
      });
      showNotice('ok', `Folha PDF A4 gerada com ${itemsToExport.length} etiqueta(s).`);
    } catch (err) {
      console.error('Erro gerando lote em PDF:', err);
      showNotice('err', 'Erro ao gerar folha PDF A4.');
    } finally {
      setIsExportingBatch(false);
    }
  };

  const handleAddSelectedToCart = () => {
    let addedCount = 0;
    selectedLabelIds.forEach(id => {
      const lbl = activeLabels.find(l => l.id === id);
      if (lbl) {
        const listing = getListingForLabel(lbl);
        if (listing && listing.status !== 'sold') {
          onAddToCart(listing, lbl.price);
          addedCount++;
        }
      }
    });
    setSelectedLabelIds([]);
    showNotice('ok', `${addedCount} disco(s) adicionados ao carrinho do caixa.`);
  };

  const getFormatLabel = (fmt: string) => {
    switch (fmt) {
      case 'thermal-80mm': return 'Térmica 80mm';
      case 'thermal-58mm': return 'Térmica 58mm';
      case 'sticker-40x25': return 'Adesivo 40x25mm';
      case 'sticker-50x30': return 'Adesivo 50x30mm';
      case 'sticker-60x40': return 'Adesivo 60x40mm';
      case 'sticker-80x50': return 'Adesivo 80x50mm';
      case 'disc-card-qr': return 'Card QR';
      case 'a4-sheet': return 'Folha A4';
      default: return fmt;
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <div className="bg-slate-900 text-white rounded-3xl p-5 shadow-xl border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-indigo-500/20 text-indigo-400 rounded-2xl border border-indigo-500/30">
            <Tag className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2 flex-wrap">
              Etiquetas QR Armazenadas
              <span className="text-xs bg-indigo-500 text-slate-950 font-black px-2.5 py-0.5 rounded-full">
                {activeLabels.length} cadastradas
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              Histórico de etiquetas impressas para reimpressão térmica rápida e venda no caixa.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onOpenScanner && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="py-2 px-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <QrCode className="h-4 w-4" />
              Ler Etiqueta no Caixa
            </button>
          )}
        </div>
      </div>

      {/* Inline Toast Notice (No window.alert!) */}
      {notice && (
        <div
          className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Selection Bulk Actions */}
      {selectedLabelIds.length > 0 && (
        <div className="bg-slate-900 text-white rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-md">
          <span className="text-xs text-emerald-300 font-black px-2">
            {selectedLabelIds.length} etiqueta(s) selecionada(s)
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={batchThermalFormat}
              onChange={(e) => setBatchThermalFormat(e.target.value as ThermalFormatType)}
              className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs font-bold text-white outline-none"
            >
              <option value="sticker-50x30">50x30mm</option>
              <option value="sticker-60x40">60x40mm</option>
              <option value="sticker-40x25">40x25mm</option>
              <option value="sticker-80x50">80x50mm</option>
              <option value="thermal-58mm">58mm</option>
              <option value="thermal-80mm">80mm</option>
            </select>
            <button
              type="button"
              disabled={isPrintingBatch}
              onClick={handleReprintSelectedThermal}
              className="py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              {isPrintingBatch ? 'Enviando...' : 'Reimprimir Térmica'}
            </button>
            <button
              type="button"
              onClick={handleAddSelectedToCart}
              className="py-1.5 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Ao Carrinho
            </button>
            <button
              type="button"
              disabled={isExportingBatch}
              onClick={handleExportSelectedToA4Pdf}
              className="py-1.5 px-3 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              {isExportingBatch ? 'Gerando...' : 'PDF A4'}
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative flex-1 w-full">
          <Search className="h-4 w-4 absolute left-3.5 top-3 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por artista, título, código (VD-...) ou gaveta..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 focus:bg-white rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={selectedFormat}
            onChange={(e) => setSelectedFormat(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none cursor-pointer"
          >
            <option value="all">Todos os Formatos</option>
            <option value="sticker-50x30">Adesivo 50x30mm</option>
            <option value="sticker-60x40">Adesivo 60x40mm</option>
            <option value="sticker-40x25">Adesivo 40x25mm</option>
            <option value="sticker-80x50">Adesivo 80x50mm</option>
            <option value="thermal-58mm">Térmica 58mm</option>
            <option value="thermal-80mm">Térmica 80mm</option>
            <option value="disc-card-qr">Card QR Code</option>
          </select>

          {activeLabels.length > 0 && (
            <button
              type="button"
              onClick={handleSelectAll}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {selectedLabelIds.length === filteredLabels.length && filteredLabels.length > 0 ? 'Desmarcar' : 'Marcar Todos'}
            </button>
          )}
        </div>
      </div>

      {/* Cards Grid */}
      {filteredLabels.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 space-y-3">
          <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto">
            <Tag className="h-8 w-8" />
          </div>
          <h4 className="text-base font-bold text-slate-800">Nenhuma etiqueta encontrada</h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {activeLabels.length === 0
              ? 'Ao imprimir etiquetas térmicas ou QR codes para seus discos, elas ficam salvas aqui automaticamente.'
              : 'Nenhum resultado corresponde aos filtros digitados.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredLabels.map((lbl) => {
            const isSelected = selectedLabelIds.includes(lbl.id);
            const linkedListing = getListingForLabel(lbl);
            const isSold = linkedListing?.status === 'sold';

            return (
              <motion.div
                key={lbl.id}
                layout
                className={`bg-white rounded-2xl border transition-all overflow-hidden flex flex-col justify-between ${
                  isSelected ? 'border-indigo-500 shadow-md ring-2 ring-indigo-500/20' : 'border-slate-200 shadow-xs hover:border-slate-300'
                }`}
              >
                <div className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelect(lbl.id)}
                        className="h-4 w-4 text-indigo-600 rounded cursor-pointer"
                      />
                      <span className="text-[11px] font-mono font-black bg-indigo-50 text-indigo-800 px-2 py-0.5 rounded-md border border-indigo-200">
                        {lbl.barcode}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 flex-wrap justify-end">
                      <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                        {getFormatLabel(lbl.format)}
                      </span>
                      {isSold ? (
                        <span className="text-[10px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded">Vendido</span>
                      ) : (
                        <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">Disponível</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <h4 className="text-sm font-black text-slate-900 line-clamp-1">{lbl.artist}</h4>
                    <p className="text-xs font-semibold text-slate-600 line-clamp-1">{lbl.title}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {[lbl.year, lbl.country, lbl.label, lbl.catno].filter(Boolean).join(' • ')}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <div className="flex items-center gap-1.5">
                      {lbl.drawer && (
                        <span className="font-mono text-[10px] font-bold bg-amber-50 text-amber-900 px-2 py-0.5 rounded border border-amber-200">
                          {lbl.drawer}
                        </span>
                      )}
                      <span className="text-[10px] font-bold text-slate-600 font-mono">
                        {lbl.mediaCondition}/{lbl.sleeveCondition}
                      </span>
                    </div>
                    <span className="font-mono font-black text-emerald-600 text-sm">
                      R$ {Number(lbl.price || 0).toFixed(2).replace('.', ',')}
                    </span>
                  </div>

                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    <span>{new Date(lbl.createdAt).toLocaleDateString('pt-BR')}</span>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isSold || !linkedListing}
                      onClick={() => linkedListing && onAddToCart(linkedListing, lbl.price)}
                      className={`py-1.5 px-2.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                        isSold || !linkedListing
                          ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs'
                      }`}
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      <span>{isSold ? 'Vendido' : 'Ao Carrinho'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePrintModal(linkedListing || buildFallbackListing(lbl), lbl.format)}
                      className="p-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg cursor-pointer"
                      title="Reimprimir etiqueta térmica"
                    >
                      <Printer className="h-3.5 w-3.5 text-indigo-600" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadSinglePdf(lbl)}
                      className="p-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg cursor-pointer"
                      title="Baixar PDF da etiqueta"
                    >
                      <Download className="h-3.5 w-3.5 text-slate-700" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteLabel(lbl.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                    title="Remover do histórico"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};
