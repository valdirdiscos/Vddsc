/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  X, Copy, Check, Hash, Download, Share2, Sparkles,
  MessageCircle, Film, Layers, Smartphone, Image as ImageIcon,
  Bookmark, Lightbulb, RefreshCw, Instagram, CheckCircle2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  buildInstagramAdKit,
  renderInstagramArtToCanvas,
  getSavedInstagramHandle,
  saveInstagramHandle,
  InstagramListingInput,
  InstagramTone,
  InstagramArtRatio,
  InstagramArtTheme
} from '../utils/instagramAd';

interface InstagramAdModalProps {
  isOpen: boolean;
  onClose: () => void;
  listing: InstagramListingInput | null;
}

type ModalTab = 'feed' | 'hashtags' | 'carousel' | 'reels' | 'stories' | 'art';

const TONE_OPTIONS: Array<{ id: InstagramTone; label: string; desc: string }> = [
  { id: 'collector', label: 'Colecionador', desc: 'Nostalgia e desejo' },
  { id: 'direct', label: 'Venda Rápida', desc: 'Objetivo e claro' },
  { id: 'urgency', label: 'Urgência', desc: 'Peça única' },
  { id: 'technical', label: 'Goldmine', desc: 'Foco na ficha' }
];

export const InstagramAdModal: React.FC<InstagramAdModalProps> = ({
  isOpen,
  onClose,
  listing
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('feed');
  const [tone, setTone] = useState<InstagramTone>('collector');
  const [handle, setHandle] = useState<string>(() => getSavedInstagramHandle());
  const [includePrice, setIncludePrice] = useState(true);
  const [editableCaption, setEditableCaption] = useState('');
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Canvas art generator settings
  const [artRatio, setArtRatio] = useState<InstagramArtRatio>('4:5');
  const [artTheme, setArtTheme] = useState<InstagramArtTheme>('obsidian');
  const [artBadge, setArtBadge] = useState('');
  const [artDataUrl, setArtDataUrl] = useState<string>('');
  const [isRenderingArt, setIsRenderingArt] = useState(false);

  const kit = useMemo(() => {
    if (!listing) return null;
    return buildInstagramAdKit(listing, { tone, handle, includePrice });
  }, [listing, tone, handle, includePrice]);

  // Keep editable caption & recommended tags synced when switching listing/tone/price
  useEffect(() => {
    if (!kit) return;
    setEditableCaption(kit.feedCaption);
    setSelectedTags(new Set(kit.hashtags.recommendedMix));
  }, [kit?.feedCaption, listing?.id, tone, includePrice]);

  // Render art preview when modal opens or settings change
  useEffect(() => {
    if (!isOpen || !listing) return;
    let alive = true;
    setIsRenderingArt(true);
    renderInstagramArtToCanvas(listing, {
      ratio: artRatio,
      theme: artTheme,
      showPrice: includePrice,
      handle,
      badgeText: artBadge.trim() || undefined
    })
      .then(url => {
        if (alive) setArtDataUrl(url);
      })
      .catch(err => console.error('Erro gerando arte Instagram:', err))
      .finally(() => {
        if (alive) setIsRenderingArt(false);
      });
    return () => { alive = false; };
  }, [isOpen, listing, artRatio, artTheme, includePrice, handle, artBadge]);

  if (!isOpen || !listing || !kit) return null;

  const activeTagsList = Array.from(selectedTags);
  const fullPostWithTags = `${editableCaption.trim()}\n\n.\n.\n.\n${activeTagsList.join(' ')}`.trim();

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleChangeHandle = (value: string) => {
    const clean = value.replace(/^@/, '').replace(/\s+/g, '');
    setHandle(clean);
    saveInstagramHandle(clean);
  };

  const toggleTag = (tag: string) => {
    setSelectedTags(prev => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  };

  const handleDownloadArt = () => {
    if (!artDataUrl) return;
    const link = document.createElement('a');
    const safeArtist = (listing.release.artist || 'disco').toLowerCase().replace(/[^a-z0-9]/g, '-');
    link.download = `instagram-${artRatio.replace(':', 'x')}-${kit.barcode}-${safeArtist}.png`;
    link.href = artDataUrl;
    link.click();
  };

  const handleNativeShare = async () => {
    if (!navigator.share) {
      copyText('all', fullPostWithTags);
      return;
    }
    try {
      const shareData: ShareData = {
        title: `${listing.release.artist} - ${listing.release.title}`,
        text: fullPostWithTags
      };
      if (artDataUrl && navigator.canShare) {
        const res = await fetch(artDataUrl);
        const blob = await res.blob();
        const file = new File([blob], `valdir-discos-${kit.barcode}.png`, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          shareData.files = [file];
        }
      }
      await navigator.share(shareData);
    } catch {}
  };

  const CopyBtn: React.FC<{ k: string; text: string; label: string; className?: string }> = ({
    k,
    text,
    label,
    className
  }) => (
    <button
      type="button"
      onClick={() => copyText(k, text)}
      className={
        className ||
        'px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer'
      }
    >
      {copiedKey === k ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{copiedKey === k ? 'Copiado!' : label}</span>
    </button>
  );

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          className="relative w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94vh]"
        >
          {/* Header */}
          <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-fuchsia-700 via-pink-600 to-orange-500 text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 bg-white/15 backdrop-blur-xs rounded-2xl border border-white/25 shrink-0">
                <Instagram className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-black tracking-tight flex items-center gap-2 flex-wrap">
                  Estúdio de Anúncio Instagram
                  <span className="text-[10px] font-mono bg-black/25 px-2 py-0.5 rounded-full">
                    {kit.barcode}
                  </span>
                </h3>
                <p className="text-[11px] text-white/90 truncate">
                  {listing.release.artist} — {listing.release.title} ({kit.formatLabel})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-white/80 hover:text-white hover:bg-white/15 rounded-xl transition-all cursor-pointer shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Quick Controls Bar */}
          <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-slate-500 uppercase text-[10px]">Tom:</span>
              <div className="inline-flex bg-white border border-slate-200 rounded-xl p-0.5">
                {TONE_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTone(opt.id)}
                    title={opt.desc}
                    className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer transition-all ${
                      tone === opt.id ? 'bg-pink-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center bg-white border border-slate-200 rounded-xl px-2.5 py-1">
                <span className="text-slate-400 font-bold mr-0.5">@</span>
                <input
                  type="text"
                  value={handle}
                  onChange={e => handleChangeHandle(e.target.value)}
                  placeholder="valdirdiscos"
                  className="w-28 text-xs font-bold text-slate-800 outline-none bg-transparent"
                  title="Seu @usuario da página do Instagram (salvo automaticamente)"
                />
              </div>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-700 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={includePrice}
                  onChange={e => setIncludePrice(e.target.checked)}
                  className="rounded text-pink-600"
                />
                Mostrar preço ({kit.priceFormatted})
              </label>
            </div>
          </div>

          {/* Tabs */}
          <div className="px-4 sm:px-6 pt-2.5 bg-white border-b border-slate-200 flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'feed', label: 'Post Feed', icon: Sparkles },
              { id: 'hashtags', label: `Hashtags (${activeTagsList.length})`, icon: Hash },
              { id: 'carousel', label: 'Carrossel (5)', icon: Layers },
              { id: 'reels', label: 'Reels', icon: Film },
              { id: 'stories', label: 'Stories (3)', icon: Smartphone },
              { id: 'art', label: 'Arte PNG', icon: ImageIcon }
            ].map(tab => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as ModalTab)}
                  className={`px-3 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-pink-600 text-pink-700 bg-pink-50/50 rounded-t-xl'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Body Content */}
          <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5 bg-slate-50/50">
            {/* TAB: FEED */}
            {activeTab === 'feed' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-600">
                      Legenda Completa (editável)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <CopyBtn
                        k="caption"
                        text={editableCaption}
                        label="Só Legenda"
                        className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      />
                      <CopyBtn
                        k="all-top"
                        text={fullPostWithTags}
                        label="Legenda + Hashtags"
                        className="px-3 py-1.5 bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-700 hover:to-pink-700 text-white rounded-xl text-[11px] font-black flex items-center gap-1 cursor-pointer shadow-xs"
                      />
                    </div>
                  </div>
                  <textarea
                    value={editableCaption}
                    onChange={e => setEditableCaption(e.target.value)}
                    rows={16}
                    className="w-full p-4 bg-white border border-slate-200 rounded-2xl text-xs leading-relaxed text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-pink-500/40 focus:border-pink-500 shadow-xs"
                  />
                  <div className="text-[11px] text-slate-500 flex items-center justify-between">
                    <span>{editableCaption.length} / 2200 caracteres (limite do Instagram)</span>
                    <span className="text-emerald-700 font-bold">
                      ✔ Avaliação visual Goldmine incluída
                    </span>
                  </div>
                </div>

                {/* Engagement Extras Side Column */}
                <div className="lg:col-span-5 space-y-3">
                  {/* Pinned Comment */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-slate-800 flex items-center gap-1.5">
                        <Bookmark className="h-3.5 w-3.5 text-amber-500" />
                        1º Comentário Fixado
                      </span>
                      <CopyBtn
                        k="pinned"
                        text={kit.pinnedComment}
                        label="Copiar"
                        className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      />
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed whitespace-pre-wrap">{kit.pinnedComment}</p>
                  </div>

                  {/* Quick DM Reply */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-slate-800 flex items-center gap-1.5">
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                        Resposta Direct ("QUERO")
                      </span>
                      <CopyBtn
                        k="dm"
                        text={kit.dmReply}
                        label="Copiar"
                        className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      />
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed whitespace-pre-wrap max-h-40 overflow-y-auto">
                      {kit.dmReply}
                    </p>
                  </div>

                  {/* Alt Text SEO */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-slate-800 flex items-center gap-1.5">
                        <Lightbulb className="h-3.5 w-3.5 text-indigo-600" />
                        Texto Alternativo (SEO)
                      </span>
                      <CopyBtn
                        k="alt"
                        text={kit.altText}
                        label="Copiar"
                        className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      />
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{kit.altText}</p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB: HASHTAGS */}
            {activeTab === 'hashtags' && (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-black uppercase text-slate-800">
                        Hashtags Selecionadas ({activeTagsList.length})
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Clique em qualquer tag abaixo para ligar ou desligar. O mix ideal tem de 10 a 15 hashtags relevantes.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setSelectedTags(new Set(kit.hashtags.recommendedMix))}
                        className="px-2.5 py-1.5 bg-pink-50 hover:bg-pink-100 text-pink-800 border border-pink-200 rounded-xl text-[11px] font-bold cursor-pointer"
                      >
                        Mix Ideal ({kit.hashtags.recommendedMix.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedTags(new Set(kit.hashtags.all))}
                        className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-bold cursor-pointer"
                      >
                        Todas ({kit.hashtags.all.length})
                      </button>
                      <CopyBtn k="tags" text={activeTagsList.join(' ')} label="Copiar Hashtags" />
                    </div>
                  </div>

                  <div className="p-3 bg-slate-950 text-pink-200 rounded-xl font-mono text-xs leading-relaxed break-words">
                    {activeTagsList.length > 0 ? activeTagsList.join(' ') : 'Nenhuma hashtag selecionada.'}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {[
                    { title: 'Artista, Álbum & Época', color: 'indigo', tags: kit.hashtags.artist },
                    { title: 'Gênero & Estilo Musical', color: 'pink', tags: kit.hashtags.genre },
                    { title: 'Comunidade Vinil / Mídia Física', color: 'emerald', tags: kit.hashtags.niche },
                    { title: 'Loja & Alcance Regional', color: 'amber', tags: kit.hashtags.store }
                  ].map(group => (
                    <div key={group.title} className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2">
                      <span className="text-[11px] font-black uppercase text-slate-700 block">{group.title}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {group.tags.map(tag => {
                          const on = selectedTags.has(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => toggleTag(tag)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer border ${
                                on
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {on ? '✓ ' : '+ '}
                              {tag}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Posting Tips */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
                  <h4 className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                    <Lightbulb className="h-4 w-4 text-amber-600" />
                    Dicas de Engajamento no Instagram
                  </h4>
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[11px] text-amber-900">
                    {kit.postingTips.map((tip, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* TAB: CAROUSEL */}
            {activeTab === 'carousel' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-slate-600 font-semibold">
                    Carrosséis aumentam salvamentos e alcance! Use este roteiro de 5 slides:
                  </p>
                  <CopyBtn
                    k="carousel-all"
                    text={kit.carouselSlides
                      .map(s => `SLIDE ${s.slideNumber} (${s.title}):\n${s.body}\n[Foto: ${s.visualTip}]`)
                      .join('\n\n')}
                    label="Copiar Roteiro"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {kit.carouselSlides.map(slide => (
                    <div key={slide.slideNumber} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 shadow-xs flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-pink-100 text-pink-800">
                            Slide {slide.slideNumber}/5
                          </span>
                          <span className="text-[11px] font-bold text-slate-700">{slide.title}</span>
                        </div>
                        <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                          {slide.body}
                        </p>
                      </div>
                      <p className="text-[10px] text-slate-500 italic pt-1">
                        📷 {slide.visualTip}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB: REELS */}
            {activeTab === 'reels' && (
              <div className="space-y-4">
                <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase tracking-wider text-pink-400">
                      Gancho dos primeiros 3 segundos
                    </span>
                    <CopyBtn
                      k="reels-all"
                      text={`GANCHO: ${kit.reelsScript.hook3s}\n\n${kit.reelsScript.scenes
                        .map(s => `[${s.time}] ${s.visual} | Texto: "${s.textOnScreen}"`)
                        .join('\n')}\n\nÁUDIO: ${kit.reelsScript.suggestedAudio}\n\nLEGENDA:\n${kit.reelsScript.shortCaption}`}
                      label="Copiar Roteiro Completo"
                      className="px-3 py-1.5 bg-pink-600 hover:bg-pink-500 text-white rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    />
                  </div>
                  <p className="text-sm font-black text-white">{kit.reelsScript.hook3s}</p>
                  <p className="text-[11px] text-slate-300">🎵 {kit.reelsScript.suggestedAudio}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {kit.reelsScript.scenes.map((scene, idx) => (
                    <div key={idx} className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-1.5">
                      <span className="text-[10px] font-mono font-black bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-md">
                        {scene.time}
                      </span>
                      <p className="text-xs text-slate-800 font-semibold">{scene.visual}</p>
                      <p className="text-[11px] text-pink-700 font-bold bg-pink-50 px-2.5 py-1 rounded-lg border border-pink-100">
                        Texto na tela: "{scene.textOnScreen}"
                      </p>
                    </div>
                  ))}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-800">Legenda Curta para Reels</span>
                    <CopyBtn k="reels-caption" text={kit.reelsScript.shortCaption} label="Copiar Legenda" />
                  </div>
                  <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {kit.reelsScript.shortCaption}
                  </p>
                </div>
              </div>
            )}

            {/* TAB: STORIES */}
            {activeTab === 'stories' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 font-semibold">
                  Sequência de 3 Stories com figurinhas nativas para gerar respostas no Direct:
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {kit.storiesSequence.map(story => (
                    <div key={story.step} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-xs flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">
                            Story {story.step}/3
                          </span>
                          <CopyBtn
                            k={`story-${story.step}`}
                            text={story.copy}
                            label="Copiar"
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                          />
                        </div>
                        <h5 className="text-xs font-black text-slate-900">{story.title}</h5>
                        <p className="text-xs text-slate-700 whitespace-pre-wrap bg-slate-50 p-2.5 rounded-xl border border-slate-100 leading-relaxed">
                          {story.copy}
                        </p>
                        <div className="text-[11px] font-bold text-fuchsia-800 bg-fuchsia-50 border border-fuchsia-200 rounded-xl p-2">
                          ✨ Sticker: {story.sticker}
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-500 italic">📱 {story.visualTip}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB: ART PNG */}
            {activeTab === 'art' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 space-y-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-black text-slate-700 block">Formato da Arte:</label>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: '4:5', label: 'Feed 4:5', sub: '1080×1350' },
                          { id: '1:1', label: 'Quadrado', sub: '1080×1080' },
                          { id: '9:16', label: 'Stories', sub: '1080×1920' }
                        ].map(r => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setArtRatio(r.id as InstagramArtRatio)}
                            className={`p-2 rounded-xl border text-center cursor-pointer transition-all ${
                              artRatio === r.id
                                ? 'border-pink-600 bg-pink-50 text-pink-950 ring-1 ring-pink-500'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="text-xs font-black">{r.label}</div>
                            <div className="text-[9px] text-slate-500 font-mono">{r.sub}</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-black text-slate-700 block">Visual / Tema:</label>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: 'obsidian', label: 'Vinil Dark', swatch: 'bg-zinc-900' },
                          { id: 'amber', label: 'Âmbar Retrô', swatch: 'bg-amber-800' },
                          { id: 'editorial', label: 'Marfim', swatch: 'bg-stone-200 border border-slate-400' }
                        ].map(t => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setArtTheme(t.id as InstagramArtTheme)}
                            className={`p-2 rounded-xl border flex flex-col items-center gap-1 cursor-pointer transition-all ${
                              artTheme === t.id
                                ? 'border-pink-600 bg-pink-50 text-pink-950 ring-1 ring-pink-500'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className={`w-6 h-6 rounded-full ${t.swatch}`} />
                            <span className="text-[11px] font-bold">{t.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-black text-slate-700 block">Selo do Topo (opcional):</label>
                      <input
                        type="text"
                        value={artBadge}
                        onChange={e => setArtBadge(e.target.value)}
                        placeholder="Ex: RARIDADE, NOVIDADE, OFERTA..."
                        maxLength={22}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-pink-500"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleDownloadArt}
                      disabled={!artDataUrl || isRenderingArt}
                      className="w-full py-3 bg-gradient-to-r from-fuchsia-600 to-orange-500 hover:from-fuchsia-700 hover:to-orange-600 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 cursor-pointer shadow-md"
                    >
                      <Download className="h-4 w-4" />
                      Baixar Arte em Alta Resolução (PNG)
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-7 flex flex-col items-center justify-center bg-slate-200/70 rounded-2xl p-4 border border-slate-300 min-h-[380px]">
                  {isRenderingArt ? (
                    <div className="flex flex-col items-center gap-2 text-slate-600 py-12">
                      <RefreshCw className="h-7 w-7 animate-spin text-pink-600" />
                      <span className="text-xs font-bold">Montando arte em alta resolução...</span>
                    </div>
                  ) : artDataUrl ? (
                    <img
                      src={artDataUrl}
                      alt="Prévia da Arte Instagram"
                      className="max-h-[460px] w-auto rounded-2xl shadow-xl border border-white/60"
                    />
                  ) : null}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold rounded-xl cursor-pointer"
            >
              Fechar
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {artDataUrl && (
                <button
                  type="button"
                  onClick={handleDownloadArt}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar Arte
                </button>
              )}

              <button
                type="button"
                onClick={handleNativeShare}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" />
                Compartilhar
              </button>

              <CopyBtn
                k="footer-all"
                text={fullPostWithTags}
                label="Copiar Anúncio Completo"
                className="px-4 py-2 bg-gradient-to-r from-fuchsia-600 via-pink-600 to-orange-500 hover:from-fuchsia-700 hover:to-orange-600 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md cursor-pointer"
              />
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
