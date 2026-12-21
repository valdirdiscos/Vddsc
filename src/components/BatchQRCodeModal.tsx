/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  QrCode, Printer, X, Disc, CheckSquare, Square,
  Layers, FileText, Zap, Smartphone, CheckCircle2, RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SavedListing, SavedLabel } from '../types';
import {
  formatDiscQRCodePayload,
  generateDiscQRCode,
  getCanonicalBarcode,
  getListingSalePrice,
  formatBrlPrice,
  renderThermalTicketToCanvas,
  printImagesWithoutPopup,
  getThermalFormatDimensionsMm,
  ThermalFormatType,
  QRCodeMode
} from '../utils/qrcode';
import { exportBatchListingsToPdf, exportBatchThermalLabelsToPdf } from '../utils/pdfExport';

interface BatchQRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  listings: SavedListing[];
  savedLabels?: SavedLabel[];
  onSaveLabel?: (label: SavedLabel) => void;
}

const THERMAL_FORMATS: ThermalFormatType[] = [
  'sticker-50x30',
  'sticker-60x40',
  'sticker-40x25',
  'sticker-80x50',
  'thermal-58mm',
  'thermal-80mm'
];

export const BatchQRCodeModal: React.FC<BatchQRCodeModalProps> = ({
  isOpen,
  onClose,
  listings,
  savedLabels = [],
  onSaveLabel
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [filterDrawer, setFilterDrawer] = useState<string>('all');
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [onlyUnprinted, setOnlyUnprinted] = useState(false);
  const [printMode, setPrintMode] = useState<'thermal' | 'a4'>('thermal');
  const [thermalFormat, setThermalFormat] = useState<ThermalFormatType>('sticker-50x30');
  const [qrMode, setQrMode] = useState<QRCodeMode>('compact');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isPdfGenerating, setIsPdfGenerating] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const printedBarcodes = useMemo(() => {
    const s = new Set<string>();
    savedLabels.forEach(lbl => {
      if (lbl.barcode) s.add(lbl.barcode.toUpperCase());
      if (lbl.listingId) s.add(lbl.listingId);
    });
    return s;
  }, [savedLabels]);

  const drawers = useMemo(
    () => Array.from(new Set(listings.map(l => l.drawer?.trim()).filter(Boolean))) as string[],
    [listings]
  );

  const filteredListings = useMemo(() => {
    return listings.filter(l => {
      if (onlyAvailable && l.status === 'sold') return false;
      if (filterDrawer !== 'all' && l.drawer?.trim() !== filterDrawer) return false;
      if (onlyUnprinted) {
        const bc = getCanonicalBarcode(l).toUpperCase();
        if (printedBarcodes.has(bc) || printedBarcodes.has(l.id)) return false;
      }
      return true;
    });
  }, [listings, onlyAvailable, filterDrawer, onlyUnprinted, printedBarcodes]);

  useEffect(() => {
    if (isOpen) {
      setSelectedIds(new Set(filteredListings.map(l => l.id)));
      setStatusMsg(null);
    }
  }, [isOpen, filterDrawer, onlyAvailable, onlyUnprinted, listings.length]);

  useEffect(() => {
    if (!isOpen || selectedIds.size === 0) return;

    let active = true;
    setIsGenerating(true);
    const itemsToGenerate = listings.filter(l => selectedIds.has(l.id)).slice(0, 120);

    Promise.all(
      itemsToGenerate.map(async item => {
        const payload = formatDiscQRCodePayload(item, { mode: qrMode });
        const url = await generateDiscQRCode(payload, {
          width: 240,
          margin: 2,
          color: { dark: '#000000', light: '#ffffff' }
        });
        return { id: item.id, url };
      })
    ).then(results => {
      if (!active) return;
      const map: Record<string, string> = {};
      results.forEach(r => {
        map[r.id] = r.url;
      });
      setQrMap(map);
      setIsGenerating(false);
    });

    return () => { active = false; };
  }, [isOpen, selectedIds, qrMode, listings]);

  if (!isOpen) return null;

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const selectAll = () => setSelectedIds(new Set(filteredListings.map(l => l.id)));
  const clearAll = () => setSelectedIds(new Set());

  const selectedItems = listings.filter(l => selectedIds.has(l.id));
  const dims = getThermalFormatDimensionsMm(thermalFormat);

  const recordBatchLabels = (items: SavedListing[], format: ThermalFormatType | 'a4-sheet') => {
    if (!onSaveLabel) return;
    const nowIso = new Date().toISOString();
    items.forEach(item => {
      const barcode = getCanonicalBarcode(item);
      const labelObj: SavedLabel = {
        id: `lbl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        listingId: item.id,
        barcode,
        artist: item.release.artist || 'Artista',
        title: item.release.title || 'Álbum',
        label: item.release.label,
        catno: item.release.catno,
        year: item.release.year,
        country: item.release.country,
        mediaCondition: item.condition?.mediaCondition || 'VG+',
        sleeveCondition: item.condition?.sleeveCondition || 'VG+',
        price: getListingSalePrice(item),
        drawer: item.drawer,
        format,
        copies: 1,
        createdAt: nowIso,
        printedAt: nowIso,
        qrPayload: formatDiscQRCodePayload(item, { mode: qrMode })
      };
      onSaveLabel(labelObj);
    });
  };

  const handlePrintThermalBatch = async () => {
    if (selectedItems.length === 0) return;
    setIsPrinting(true);
    setStatusMsg(`Gerando ${selectedItems.length} etiqueta(s) térmicas 1-bit...`);
    try {
      const images: string[] = [];
      for (const item of selectedItems) {
        const img = await renderThermalTicketToCanvas(item, thermalFormat, qrMode);
        if (img) images.push(img);
      }
      recordBatchLabels(selectedItems, thermalFormat);
      const ok = await printImagesWithoutPopup(images, {
        widthMm: dims.widthMm,
        heightMm: dims.heightMm,
        title: `Lote Térmico - ${images.length} etiquetas`
      });
      setStatusMsg(
        ok
          ? `${images.length} etiqueta(s) enviadas para impressão (${dims.label}).`
          : 'Impressão bloqueada pelo navegador. Clique em "Salvar PDF Térmico".'
      );
    } catch (err) {
      console.error('Erro imprimindo lote térmico:', err);
      setStatusMsg('Erro ao preparar etiquetas térmicas.');
    } finally {
      setIsPrinting(false);
    }
  };

  const handleExportPdf = async () => {
    if (selectedItems.length === 0) return;
    setIsPdfGenerating(true);
    setStatusMsg(null);
    try {
      if (printMode === 'thermal') {
        const images: string[] = [];
        for (const item of selectedItems) {
          const img = await renderThermalTicketToCanvas(item, thermalFormat, qrMode);
          if (img) images.push(img);
        }
        recordBatchLabels(selectedItems, thermalFormat);
        await exportBatchThermalLabelsToPdf(images, {
          format: thermalFormat,
          filename: `lote-termico-${thermalFormat}-${images.length}-discos.pdf`
        });
        setStatusMsg(`PDF térmico salvo (${images.length} página(s) ${dims.label}).`);
      } else {
        const itemsToExport = selectedItems.map(l => ({
          elementId: `batch-label-${l.id}`,
          artist: l.release.artist,
          title: l.release.title,
          barcode: getCanonicalBarcode(l)
        }));
        recordBatchLabels(selectedItems, 'a4-sheet');
        await exportBatchListingsToPdf(itemsToExport, {
          filename: `folha-etiquetas-a4-${selectedItems.length}-itens.pdf`
        });
        setStatusMsg(`PDF A4 salvo com ${selectedItems.length} etiqueta(s).`);
      }
    } catch (err) {
      console.error('Erro gerando PDF em lote:', err);
      setStatusMsg('Erro ao gerar o PDF das etiquetas.');
    } finally {
      setIsPdfGenerating(false);
    }
  };

  const handlePrintA4 = () => {
    recordBatchLabels(selectedItems, 'a4-sheet');
    window.print();
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.6 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm cursor-pointer no-print"
        />

        <motion.div
          initial={{ scale: 0.95, y: 15, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          exit={{ scale: 0.95, y: 15, opacity: 0 }}
          className="relative w-full max-w-5xl bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col z-10 max-h-[92vh]"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between no-print">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-black tracking-wide flex items-center gap-2 flex-wrap">
                  Etiquetas QR Code em Lote
                  <span className="text-[10px] bg-emerald-500/30 text-emerald-200 font-bold px-2 py-0.5 rounded-full border border-emerald-400/20">
                    {selectedIds.size} selecionados
                  </span>
                </h3>
                <p className="text-[11px] text-slate-300 font-medium">
                  Imprima dezenas de adesivos térmicos (rolo) ou folha A4 com QR Code nítido para o caixa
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

          {/* Controls */}
          <div className="p-3.5 bg-slate-50 border-b border-slate-200 space-y-3 text-xs no-print">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Mode Toggle */}
              <div className="inline-flex bg-white border border-slate-200 rounded-xl p-0.5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setPrintMode('thermal')}
                  className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition-all cursor-pointer flex items-center gap-1.5 ${
                    printMode === 'thermal' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Impressora Térmica
                </button>
                <button
                  type="button"
                  onClick={() => setPrintMode('a4')}
                  className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition-all cursor-pointer flex items-center gap-1.5 ${
                    printMode === 'a4' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Folha A4
                </button>
              </div>

              {printMode === 'thermal' && (
                <select
                  value={thermalFormat}
                  onChange={e => setThermalFormat(e.target.value as ThermalFormatType)}
                  className="px-3 py-1.5 bg-white border border-emerald-300 rounded-xl font-bold text-emerald-950 outline-none cursor-pointer"
                >
                  {THERMAL_FORMATS.map(fmt => (
                    <option key={fmt} value={fmt}>
                      {getThermalFormatDimensionsMm(fmt).label}
                    </option>
                  ))}
                </select>
              )}

              {/* QR Mode */}
              <div className="inline-flex bg-white border border-slate-200 rounded-xl p-0.5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setQrMode('compact')}
                  className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] cursor-pointer flex items-center gap-1 ${
                    qrMode === 'compact' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  <Zap className="h-3 w-3" /> Rápido
                </button>
                <button
                  type="button"
                  onClick={() => setQrMode('link')}
                  className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] cursor-pointer flex items-center gap-1 ${
                    qrMode === 'link' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  <Smartphone className="h-3 w-3" /> Link
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={filterDrawer}
                  onChange={e => setFilterDrawer(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl font-semibold text-slate-700 outline-none"
                >
                  <option value="all">Todas as Gavetas</option>
                  {drawers.map(d => (
                    <option key={d} value={d}>Gaveta: [{d}]</option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyAvailable}
                    onChange={e => setOnlyAvailable(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  Somente disponíveis
                </label>

                {savedLabels.length > 0 && (
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyUnprinted}
                      onChange={e => setOnlyUnprinted(e.target.checked)}
                      className="rounded text-indigo-600"
                    />
                    Sem etiqueta impressa
                  </label>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAll}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl font-bold text-slate-700 text-[11px] cursor-pointer"
                >
                  Marcar ({filteredListings.length})
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl font-bold text-slate-500 text-[11px] cursor-pointer"
                >
                  Limpar
                </button>
              </div>
            </div>

            {statusMsg && (
              <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}
          </div>

          {/* Label Grid */}
          <div className="p-4 sm:p-5 overflow-y-auto flex-1 bg-slate-100/60 print:bg-white print:p-0">
            {filteredListings.length === 0 ? (
              <div className="text-center py-16 text-slate-400 space-y-2">
                <QrCode className="h-10 w-10 mx-auto opacity-40" />
                <p className="text-xs font-bold">Nenhum disco corresponde aos filtros selecionados.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 print:grid-cols-2 print:gap-3">
                {filteredListings.map(item => {
                  const qr = qrMap[item.id];
                  const barcode = getCanonicalBarcode(item);
                  const drawerLoc = item.drawer?.trim() || 'GERAL';
                  const price = formatBrlPrice(getListingSalePrice(item));
                  const isChecked = selectedIds.has(item.id);

                  return (
                    <div
                      key={item.id}
                      id={`batch-label-${item.id}`}
                      onClick={() => toggleSelect(item.id)}
                      className={`relative bg-white border-2 rounded-2xl p-3 shadow-xs transition-all cursor-pointer select-none text-slate-900 ${
                        isChecked ? 'border-slate-900 ring-2 ring-emerald-500/20' : 'border-slate-200 opacity-55'
                      }`}
                    >
                      <div className="absolute top-2.5 right-2.5 z-10 no-print">
                        {isChecked ? (
                          <div className="h-5 w-5 bg-emerald-600 text-white rounded-md flex items-center justify-center">
                            <CheckSquare className="h-4 w-4" />
                          </div>
                        ) : (
                          <div className="h-5 w-5 bg-white border border-slate-300 rounded-md flex items-center justify-center text-slate-300">
                            <Square className="h-4 w-4" />
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between border-b border-slate-900 pb-1 mb-2 pr-6 print:pr-0">
                        <div className="flex items-center gap-1">
                          <Disc className="h-3.5 w-3.5 text-slate-900" />
                          <span className="font-black text-[10px] uppercase tracking-wider">VALDIR DISCOS</span>
                        </div>
                        <span className="font-mono text-[9px] font-bold bg-slate-900 text-white px-1.5 py-0.5 rounded">
                          {barcode}
                        </span>
                      </div>

                      <div className="flex gap-2.5 items-center">
                        <div className="shrink-0">
                          {qr ? (
                            <img
                              src={qr}
                              alt="QR"
                              className="w-18 h-18 object-contain border border-slate-300 rounded-md p-0.5"
                              style={{ imageRendering: 'pixelated' }}
                            />
                          ) : (
                            <div className="w-18 h-18 bg-slate-100 animate-pulse rounded-md" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-0.5">
                          <p className="text-xs font-black text-slate-900 uppercase truncate leading-tight">
                            {item.release.artist}
                          </p>
                          <p className="text-[11px] font-bold text-slate-700 truncate leading-tight">
                            {item.release.title}
                          </p>
                          <div className="flex items-center gap-1 text-[9px] pt-1 font-bold flex-wrap">
                            <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-300 font-mono">
                              {item.condition?.mediaCondition || 'VG+'}/{item.condition?.sleeveCondition || 'VG+'}
                            </span>
                            <span className="bg-slate-900 text-white px-1.5 py-0.5 rounded font-mono">
                              {drawerLoc}
                            </span>
                          </div>
                          <p className="text-sm font-black font-mono text-slate-950 pt-0.5">{price}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-3.5 sm:p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap gap-2 items-center justify-between no-print">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold rounded-xl cursor-pointer"
            >
              Fechar
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={selectedItems.length === 0 || isPdfGenerating || isPrinting}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FileText className="h-4 w-4 text-indigo-300" />
                <span>
                  {isPdfGenerating
                    ? 'Gerando PDF...'
                    : printMode === 'thermal'
                    ? `Salvar PDF Térmico (${selectedItems.length})`
                    : `Salvar PDF A4 (${selectedItems.length})`}
                </span>
              </button>

              {printMode === 'thermal' ? (
                <button
                  type="button"
                  onClick={handlePrintThermalBatch}
                  disabled={selectedItems.length === 0 || isPrinting || isPdfGenerating}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isPrinting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
                  Imprimir {selectedItems.length} Etiqueta(s) ({dims.label})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePrintA4}
                  disabled={selectedItems.length === 0 || isGenerating}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
                >
                  <Printer className="h-4 w-4" />
                  Imprimir Folha A4 ({selectedItems.length})
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
