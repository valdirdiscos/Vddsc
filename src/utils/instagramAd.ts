/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SavedListing, DiscogsRelease, ConditionSelection, PricingConfig } from '../types';
import {
  getListingFormatInfo,
  isNativistaGauchoItem,
  isNovelaItem,
  isVariousArtistsAlbum,
  getImportTag,
  getAlbumParticularities
} from './formatHelper';
import { getCanonicalBarcode, getListingSalePrice, formatBrlPrice } from './qrcode';
import { getImageProxyUrl } from './apiFallback';

export type InstagramTone = 'collector' | 'direct' | 'urgency' | 'technical';
export type InstagramArtRatio = '4:5' | '1:1' | '9:16';
export type InstagramArtTheme = 'obsidian' | 'amber' | 'editorial';

export interface InstagramListingInput {
  id?: string;
  barcode?: string;
  release: DiscogsRelease;
  condition?: ConditionSelection;
  pricing?: PricingConfig;
  drawer?: string;
  customImages?: string[];
  formatOverride?: SavedListing['formatOverride'];
  isNativista?: boolean;
  isNovela?: boolean;
  isDoubleAlbum?: boolean;
  isBoxSet?: boolean;
  isSpecialEdition?: boolean;
  isGatefold?: boolean;
  hasInsert?: boolean;
  specialEditionDetails?: string;
  isLote?: boolean;
  loteItems?: SavedListing['loteItems'];
  loteItemCount?: number;
  promoActive?: boolean;
  discountPercent?: number;
  originalPrice?: number;
  promoPrice?: number;
  promoBadge?: string;
  status?: SavedListing['status'];
}

export interface InstagramHashtagGroups {
  niche: string[];
  artist: string[];
  genre: string[];
  store: string[];
  recommendedMix: string[];
  all: string[];
}

export interface InstagramCarouselSlide {
  slideNumber: number;
  title: string;
  body: string;
  visualTip: string;
}

export interface InstagramStoryCard {
  step: number;
  title: string;
  copy: string;
  sticker: string;
  visualTip: string;
}

export interface InstagramReelsScript {
  hook3s: string;
  scenes: Array<{ time: string; visual: string; textOnScreen: string }>;
  suggestedAudio: string;
  shortCaption: string;
}

export interface InstagramAdKit {
  barcode: string;
  priceFormatted: string;
  originalPriceFormatted?: string;
  promoActive: boolean;
  formatLabel: string;
  feedCaption: string;
  hookLine: string;
  pinnedComment: string;
  dmReply: string;
  altText: string;
  hashtags: InstagramHashtagGroups;
  carouselSlides: InstagramCarouselSlide[];
  reelsScript: InstagramReelsScript;
  storiesSequence: InstagramStoryCard[];
  postingTips: string[];
}

const DEFAULT_HANDLE = 'valdirdiscos';

export function getSavedInstagramHandle(): string {
  try {
    const raw = localStorage.getItem('valdir_instagram_handle_v1');
    return (raw || DEFAULT_HANDLE).replace(/^@/, '').trim() || DEFAULT_HANDLE;
  } catch {
    return DEFAULT_HANDLE;
  }
}

export function saveInstagramHandle(handle: string): void {
  try {
    const clean = handle.replace(/^@/, '').trim() || DEFAULT_HANDLE;
    localStorage.setItem('valdir_instagram_handle_v1', clean);
  } catch {}
}

/**
 * Turns any phrase into a clean Instagram-safe hashtag without accents/spaces/punctuation.
 */
function toHashtag(raw: string): string {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!cleaned || cleaned.length < 2 || cleaned.length > 36) return '';
  return `#${cleaned}`;
}

function uniqueTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    const clean = t.trim().toLowerCase();
    if (!clean || !clean.startsWith('#') || clean.length < 3 || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function getFeaturedTracks(listing: InstagramListingInput): string[] {
  const tracks = Array.isArray(listing.release?.tracklist) ? listing.release.tracklist : [];
  const isVA = isVariousArtistsAlbum(listing.release);
  return tracks
    .filter(t => t && t.title && t.title.trim().length > 1)
    .slice(0, 6)
    .map(t => {
      const pos = t.position ? `${t.position}. ` : '';
      const artistPrefix = isVA && t.artist && !/various|vários/i.test(t.artist) ? `${t.artist.trim()} - ` : '';
      return `${pos}${artistPrefix}${t.title.trim()}`;
    });
}

function getFeaturedVAArtists(listing: InstagramListingInput): string[] {
  const tracks = Array.isArray(listing.release?.tracklist) ? listing.release.tracklist : [];
  const set = new Set<string>();
  for (const t of tracks) {
    const a = (t?.artist || '').trim();
    if (a && !/^various|^vários|^varios|^desconhecido/i.test(a)) {
      set.add(a);
      if (set.size >= 5) break;
    }
  }
  return Array.from(set);
}

function buildHashtagGroups(listing: InstagramListingInput, handle: string): InstagramHashtagGroups {
  const release = listing.release;
  const formatInfo = getListingFormatInfo(listing as any);
  const isVinyl = formatInfo.type.startsWith('vinyl');
  const isCd = formatInfo.type === 'cd';
  const isDvd = formatInfo.type === 'dvd';
  const isCassette = formatInfo.type === 'cassette';

  // 1. Niche format tags
  const nicheRaw = isVinyl
    ? [
        '#discosdevinil',
        '#vinilbrasil',
        '#colecionadoresdevinil',
        '#amovinil',
        '#tocadiscos',
        '#bolachao',
        '#lpbrasil',
        formatInfo.type === 'vinyl_single' ? '#compacto7' : '#disco12',
        '#garimpodevinil'
      ]
    : isCd
    ? ['#cdsbrasil', '#colecaodecds', '#amocds', '#midiafisica', '#musicabrasil', '#colecionadoresdecds']
    : isDvd
    ? ['#dvdmusical', '#showsemdvd', '#midiafisica', '#colecionadoresdemusica']
    : isCassette
    ? ['#fitak7', '#cassete', '#culturacassete', '#midiafisica', '#nostalgiaretro']
    : ['#midiafisica', '#discosdevinil', '#colecionadoresdemusica'];

  // 2. Artist / Album / Year / Label tags
  const artistTags: string[] = [];
  const isVA = isVariousArtistsAlbum(release);
  if (isVA) {
    getFeaturedVAArtists(listing).slice(0, 3).forEach(a => artistTags.push(toHashtag(a)));
    artistTags.push('#coletanea');
  } else {
    artistTags.push(toHashtag(release.artist));
    const firstWordArtist = (release.artist || '').split(/[,&\/]/)[0];
    if (firstWordArtist && firstWordArtist !== release.artist) {
      artistTags.push(toHashtag(firstWordArtist));
    }
  }
  if (release.title && !isVA) {
    const shortTitle = release.title.replace(/\(.*?\)/g, '').trim();
    if (shortTitle.length <= 28) artistTags.push(toHashtag(shortTitle));
  }
  const yearStr = String(release.year || '').trim();
  if (/^\d{4}$/.test(yearStr)) {
    const decade = yearStr.slice(0, 3) + '0';
    artistTags.push(`#anos${decade}`);
    artistTags.push(`#musica${decade}s`);
  }
  if (release.label && release.label.length <= 24) {
    artistTags.push(toHashtag(release.label));
  }

  // 3. Genre & Style smart Brazilian mapping
  const genrePool: string[] = [];
  const rawTerms = [
    ...(Array.isArray(release.genres) ? release.genres : []),
    ...(Array.isArray(release.styles) ? release.styles : [])
  ].map(s => String(s || '').toLowerCase());
  const combinedText = `${rawTerms.join(' ')} ${release.title || ''} ${release.artist || ''}`.toLowerCase();

  if (listing.isNativista || isNativistaGauchoItem(listing as any)) {
    genrePool.push('#musicanativista', '#musicagaucha', '#tradicionalismo', '#riograndedosul', '#ctggaucho');
  }
  if (listing.isNovela || isNovelaItem(listing as any)) {
    genrePool.push('#trilhadenovela', '#trilhasonora', '#somlivre', '#novelasantigas', '#nostalgia');
  }
  if (/mpb|bossa/.test(combinedText)) genrePool.push('#mpb', '#mpbclassica', '#musicabrasileira', '#bossanova');
  if (/samba|pagode|choro/.test(combinedText)) genrePool.push('#samba', '#sambaraiz', '#sambabrasil');
  if (/forr|bai[aã]o|nordest/.test(combinedText)) genrePool.push('#forro', '#musicanordestina', '#forropedeserra');
  if (/sertanej|caipira/.test(combinedText)) genrePool.push('#sertanejo', '#sertanejoraiz', '#modao');
  if (/rock|punk|grunge|post-punk|new wave/.test(combinedText)) genrePool.push('#rock', '#rockvinil', '#classicrock');
  if (/br rock|rock nacional|pop rock/.test(combinedText)) genrePool.push('#rocknacional', '#rockbrasil');
  if (/metal|hard rock|thrash|heavy/.test(combinedText)) genrePool.push('#heavymetal', '#hardrock', '#metalvinil');
  if (/soul|funk|disco|boogie|r&b/.test(combinedText)) genrePool.push('#soulmusic', '#funk70s', '#discomusic', '#groove');
  if (/jazz|fusion|swing/.test(combinedText)) genrePool.push('#jazz', '#jazzvinil', '#jazzbrasil');
  if (/blues/.test(combinedText)) genrePool.push('#blues', '#bluesvinil');
  if (/reggae|dub|ska/.test(combinedText)) genrePool.push('#reggae', '#reggaegram', '#rootsreggae');
  if (/pop|synth/.test(combinedText)) genrePool.push('#popclassico', '#popretro', '#anos80pop');
  if (/electronic|house|techno|ambient/.test(combinedText)) genrePool.push('#musicaeletronica', '#vinylonly', '#djvinil');
  if (/hip hop|rap/.test(combinedText)) genrePool.push('#hiphopvinil', '#rapnacional', '#boombap');
  if (/latin|bolero|tango|salsa/.test(combinedText)) genrePool.push('#musicalatina', '#bolero');
  if (/classical|cl[aá]ssic|erudit/.test(combinedText)) genrePool.push('#musicaclassica', '#erudito');

  // Include cleaned Discogs tags if pool is small
  if (genrePool.length < 4) {
    rawTerms.slice(0, 3).forEach(t => genrePool.push(toHashtag(t)));
  }
  if (genrePool.length === 0) {
    genrePool.push('#musicabrasileira', '#classicosdamusica');
  }

  // 4. Store / Local / Buying tags
  const cleanHandle = handle.replace(/^@/, '').toLowerCase().replace(/[^a-z0-9._]/g, '') || DEFAULT_HANDLE;
  const storeRaw = [
    toHashtag(cleanHandle),
    '#valdirdiscos',
    '#lojadediscos',
    '#sebodiscos',
    '#compredevinil',
    '#enviamosparatodobrasil',
    '#santamariars',
    '#riograndedosul'
  ];

  const niche = uniqueTags(nicheRaw);
  const artist = uniqueTags(artistTags);
  const genre = uniqueTags(genrePool);
  const store = uniqueTags(storeRaw);

  // Recommended optimal mix (~15 high-signal hashtags balanced across size tiers)
  const recommendedMix = uniqueTags([
    ...store.slice(0, 2),
    ...artist.slice(0, 3),
    ...genre.slice(0, 4),
    ...niche.slice(0, 4),
    '#enviamosparatodobrasil',
    '#compredevinil'
  ]).slice(0, 15);

  const all = uniqueTags([...recommendedMix, ...niche, ...artist, ...genre, ...store]).slice(0, 25);

  return { niche, artist, genre, store, recommendedMix, all };
}

function pickHook(listing: InstagramListingInput, tone: InstagramTone): string {
  const artist = listing.release.artist || 'Clássico';
  const title = listing.release.title || 'Edição Especial';
  const year = listing.release.year ? ` (${listing.release.year})` : '';
  const formatInfo = getListingFormatInfo(listing as any);
  const isVA = isVariousArtistsAlbum(listing.release);
  const vaArtists = isVA ? getFeaturedVAArtists(listing) : [];
  const headline = isVA && vaArtists.length > 0
    ? `${title} — com ${vaArtists.slice(0, 3).join(', ')}`
    : `${artist} — ${title}`;

  const promoBadge = listing.promoActive || listing.pricing?.promoActive
    ? (listing.promoBadge || listing.pricing?.promoBadge || 'PROMOÇÃO')
    : '';

  if (promoBadge) {
    return `🔥 ${promoBadge}! Olha esse ${formatInfo.badgeLabel} que acabou de entrar na oferta: ${headline}${year}!`;
  }

  switch (tone) {
    case 'urgency':
      return `🚨 EXEMPLAR ÚNICO! Chegou e não costuma durar na estante: ${headline}${year} (${formatInfo.badgeLabel}).`;
    case 'direct':
      return `📀 DISPONÍVEL AGORA | ${headline}${year} — ${formatInfo.badgeLabel}`;
    case 'technical':
      return `🔎 GARIMPO CATALOGADO • ${headline}${year} | ${formatInfo.fullLabel}`;
    case 'collector':
    default:
      return `✨ Daqueles discos que fazem qualquer colecionador parar o dedo na tela: ${headline}${year}!`;
  }
}

export function buildInstagramAdKit(
  listing: InstagramListingInput,
  options: {
    tone?: InstagramTone;
    handle?: string;
    includePrice?: boolean;
  } = {}
): InstagramAdKit {
  const tone = options.tone || 'collector';
  const handle = (options.handle || getSavedInstagramHandle()).replace(/^@/, '').trim() || DEFAULT_HANDLE;
  const includePrice = options.includePrice ?? true;

  const release = listing.release;
  const formatInfo = getListingFormatInfo(listing as any);
  const barcode = getCanonicalBarcode(listing);
  const priceNum = getListingSalePrice(listing);
  const priceFormatted = formatBrlPrice(priceNum);
  const promoActive = Boolean(listing.promoActive || listing.pricing?.promoActive);
  const origPriceNum = Number(listing.originalPrice || listing.pricing?.originalPrice || 0);
  const originalPriceFormatted = promoActive && origPriceNum > priceNum ? formatBrlPrice(origPriceNum) : undefined;
  const discountPct = Number(listing.discountPercent || listing.pricing?.discountPercent || 0);

  const mediaCond = listing.condition?.mediaCondition || 'VG+';
  const sleeveCond = listing.condition?.sleeveCondition || 'VG+';
  const hasInsert = Boolean(listing.condition?.hasInsert || listing.hasInsert);
  const insertCond = listing.condition?.insertCondition || '';
  const isOnlySleeve = Boolean(listing.condition?.isOnlySleeve);
  const isOnlyMedia = Boolean(listing.condition?.isOnlyMedia);
  const importTag = getImportTag(release.country);
  const isVA = isVariousArtistsAlbum(release);
  const vaArtists = isVA ? getFeaturedVAArtists(listing) : [];
  const featuredTracks = getFeaturedTracks(listing);
  const particularities = getAlbumParticularities(listing as any);

  const titleDisplay = isVA && vaArtists.length > 0
    ? `${release.title} (${vaArtists.slice(0, 3).join(', ')})`
    : `${release.artist} — ${release.title}`;

  const hookLine = pickHook(listing, tone);
  const hashtags = buildHashtagGroups(listing, handle);

  // Condition & specs block (STRICT adherence to Valdir Discos visual-only Goldmine rules!)
  const specLines: string[] = [
    `💿 Formato: ${formatInfo.fullLabel}`,
    release.label ? `🏷️ Selo: ${release.label}${release.catno ? ` (${release.catno})` : ''}` : release.catno ? `🏷️ Catálogo: ${release.catno}` : '',
    release.year || release.country ? `🌍 Edição: ${[release.year, release.country || 'Brasil', importTag ? 'Importado' : ''].filter(Boolean).join(' • ')}` : ''
  ].filter(Boolean);

  if (particularities.length > 0) {
    specLines.push(`⭐ Diferencial: ${particularities.slice(0, 3).join(' • ')}`);
  }

  const condLines: string[] = [];
  if (isOnlySleeve) {
    condLines.push(`📦 Item: Apenas a Capa (sem o disco) • Estado visual: ${sleeveCond}`);
  } else if (isOnlyMedia) {
    condLines.push(`⚫ Item: Apenas a Mídia (sem a capa) • Estado visual: ${mediaCond}`);
  } else {
    condLines.push(`🔎 Mídia: ${mediaCond} | Capa: ${sleeveCond}${hasInsert ? ` | Encarte: ${insertCond || 'Incluso'}` : ''}`);
  }
  if (listing.condition?.mediaDetails?.trim()) {
    condLines.push(`   • Mídia: ${listing.condition.mediaDetails.trim()}`);
  }
  if (listing.condition?.sleeveDetails?.trim()) {
    condLines.push(`   • Capa: ${listing.condition.sleeveDetails.trim()}`);
  }

  // Value block
  const priceBlock = includePrice && priceNum > 0
    ? promoActive && originalPriceFormatted
      ? `💰 De ${originalPriceFormatted} por *${priceFormatted}*${discountPct > 0 ? ` (${discountPct}% OFF)` : ''} • Cód: ${barcode}`
      : `💰 Valor: *${priceFormatted}* • Cód: ${barcode}`
    : `📩 Consulte valor pelo Direct informando o código: ${barcode}`;

  // Tracks block
  const tracksBlock = featuredTracks.length > 0
    ? `🎶 Destaques no repertório:\n${featuredTracks.map(t => `• ${t}`).join('\n')}`
    : '';

  // Engagement question customized for album
  const engagementQuestion = isVA
    ? `Qual faixa ou artista dessa coletânea não pode faltar na sua estante? Conta nos comentários! 👇`
    : `Qual é a sua música favorita de ${release.artist}? Comenta aqui embaixo! 👇`;

  // Mandatory Valdir Discos Goldmine visual-only disclaimer + shipping quality (NO turntable testing promise!)
  const careBlock = [
    `✅ Padrão de envio @${handle}:`,
    `• Higienização profissional cuidadosa`,
    `• Plásticos protetores novos (interno e externo)`,
    `• Embalagem blindada reforçada com papelão duplo`,
    `• Envio para todo o Brasil 📦`,
    ``,
    `⚠️ Avaliação exclusivamente visual sob luz forte no padrão internacional Goldmine (devido ao grande volume do acervo, os discos não são reproduzidos na agulha antes do envio).`
  ].join('\n');

  const ctaLine =
    tone === 'urgency'
      ? `⚡ É peça única! Comenta "QUERO" agora ou chama no Direct com o código ${barcode} pra reservar antes que vá embora!`
      : `💬 Gostou? Comenta "QUERO" que te chamo no Direct agora mesmo!\n🔖 Já salva esse post pra não perder esse exemplar.`;

  const feedParts = [
    hookLine,
    '',
    specLines.join('\n'),
    condLines.join('\n'),
    '',
    tracksBlock,
    tracksBlock ? '' : null,
    priceBlock,
    '',
    careBlock,
    '',
    ctaLine,
    '',
    engagementQuestion
  ].filter((part): part is string => part !== null);

  const feedCaption = feedParts.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  // Carousel 5 slides
  const carouselSlides: InstagramCarouselSlide[] = [
    {
      slideNumber: 1,
      title: 'Capa + Gancho',
      body: `${titleDisplay}\n${release.year || ''} ${release.country ? `• ${release.country}` : ''}\n${promoActive ? `OFERTA ${discountPct > 0 ? `${discountPct}% OFF` : ''}` : formatInfo.badgeLabel}`.trim(),
      visualTip: 'Use a arte 4:5 gerada aqui no modal (Slide 1 chama atenção no Feed).'
    },
    {
      slideNumber: 2,
      title: 'Detalhes da Edição',
      body: specLines.join('\n') + (particularities.length ? `\n${particularities.join(', ')}` : ''),
      visualTip: 'Fotografe contracapa ou selo central do disco sob boa luz natural.'
    },
    {
      slideNumber: 3,
      title: 'Destaques Musicais',
      body: featuredTracks.length > 0
        ? `Faixas pra você lembrar:\n${featuredTracks.map(t => `• ${t}`).join('\n')}`
        : `Um item marcante de ${release.artist} para sua coleção de ${formatInfo.badgeLabel}.`,
      visualTip: 'Mostre a lista de faixas ou encarte aberto (se houver).'
    },
    {
      slideNumber: 4,
      title: 'Estado Goldmine & Cuidado',
      body: `${condLines.join('\n')}\n\n✔ Higienização profissional\n✔ Plásticos novos (int/ext)\n✔ Embalagem blindada reforçada\n(Avaliação visual sob luz forte — padrão Goldmine)`,
      visualTip: 'Foto da superfície do disco inclinada na luz mostrando o brilho visual.'
    },
    {
      slideNumber: 5,
      title: 'Preço & Chamada',
      body: `${includePrice && priceNum > 0 ? priceFormatted : 'Consulte no Direct'}\nCódigo: ${barcode}\n\nComenta "QUERO" ou manda Direct!\n@${handle}`,
      visualTip: 'Destaque o botão de salvar e o pedido de comentário "QUERO".'
    }
  ];

  // Reels script (NO turntable playback promise!)
  const reelsScript: InstagramReelsScript = {
    hook3s: `"Olha o ${formatInfo.badgeLabel} que acabou de chegar no acervo da Valdir Discos!"`,
    scenes: [
      {
        time: '0–3s',
        visual: 'Close na capa entrando na tela com movimento rápido e boa iluminação.',
        textOnScreen: `${formatInfo.badgeLabel} • ${isVA ? release.title : release.artist}`
      },
      {
        time: '3–9s',
        visual: 'Vire para a contracapa, mostre encarte (se houver) e aproxime do selo/detalhes.',
        textOnScreen: `${[release.year, release.label, importTag ? 'IMPORTADO' : release.country].filter(Boolean).join(' • ')}`
      },
      {
        time: '9–15s',
        visual: 'Mostre a mídia sob luz forte (avaliação visual Goldmine) e o plástico protetor novo.',
        textOnScreen: `Mídia ${mediaCond} / Capa ${sleeveCond} • Higienizado`
      },
      {
        time: '15–20s',
        visual: 'Volte para a capa de frente segurando firme para fechar o vídeo.',
        textOnScreen: `${includePrice && priceNum > 0 ? priceFormatted : 'Chama no Direct'} • Comenta QUERO!`
      }
    ],
    suggestedAudio: featuredTracks[0]
      ? `Use o áudio nativo do Instagram de: "${featuredTracks[0]}" (${isVA ? 'trilha do álbum' : release.artist})`
      : `Use um trecho musical oficial de ${release.artist} direto da biblioteca do Instagram`,
    shortCaption: `${hookLine}\n\n${priceBlock}\nComenta "QUERO" que te mando os detalhes no Direct! 👇\n${hashtags.recommendedMix.slice(0, 10).join(' ')}`
  };

  // Interactive Stories sequence
  const storiesSequence: InstagramStoryCard[] = [
    {
      step: 1,
      title: 'Story 1 — Enquete de Aquecimento',
      copy: isVA
        ? `Quem aí conhece essa coletânea clássica "${release.title}"?`
        : `Sinceridade de colecionador: você teria esse ${formatInfo.badgeLabel} de ${release.artist} na sua estante?`,
      sticker: isVA ? 'Enquete: "Tenho/Amo!" / "Preciso conhecer"' : 'Enquete: "Quero na estante!" / "Já tenho!"',
      visualTip: 'Use a Arte 9:16 gerada ao lado como fundo do Story.'
    },
    {
      step: 2,
      title: 'Story 2 — Detalhes + Termômetro',
      copy: `${titleDisplay}\nMídia ${mediaCond} / Capa ${sleeveCond} (avaliação visual Goldmine)\nHigienizado + plásticos novos + envio blindado!`,
      sticker: 'Termômetro de emoji: 🔥 "Qual nota você dá pra essa capa?"',
      visualTip: 'Foto real da capa/disco ou contracapa com luz natural.'
    },
    {
      step: 3,
      title: 'Story 3 — Conversão Direta',
      copy: `${includePrice && priceNum > 0 ? `${priceFormatted} • ` : ''}Cód: ${barcode}\nExemplar único disponível em @${handle}!`,
      sticker: 'Caixinha / Resposta Rápida: "Mande QUERO para reservar agora"',
      visualTip: 'Deixe um espaço livre na parte inferior para colar o sticker de resposta.'
    }
  ];

  const pinnedComment = isVA
    ? `📌 Cód. ${barcode} • Quer reservar? Responde "QUERO" aqui que te chamo no Direct! E me conta: qual artista dessa coletânea é o seu favorito?`
    : `📌 Cód. ${barcode} • Quer garantir esse exemplar? Comenta "QUERO" aqui que envio os detalhes no Direct! Qual faixa de ${release.artist} mais marca você?`;

  const dmReply = [
    `Olá! Tudo bem? 😊 Obrigado pelo interesse no disco na @${handle}!`,
    ``,
    `📀 *${titleDisplay}* (${formatInfo.badgeLabel})`,
    `🔎 Avaliação visual Goldmine: Mídia ${mediaCond} / Capa ${sleeveCond}`,
    includePrice && priceNum > 0 ? `💰 Valor: ${priceFormatted}` : '',
    `🔖 Código: ${barcode}`,
    ``,
    `Vai higienizado, com plásticos protetores novos (interno e externo) e embalagem blindada reforçada com papelão duplo. (Avaliação exclusivamente visual sob luz forte — padrão Goldmine.)`,
    ``,
    `Me passa seu CEP que já calculo o frete certinho pra você! 📦✨`
  ].filter(Boolean).join('\n');

  const altText = `Capa do ${formatInfo.fullLabel} "${release.title}" de ${release.artist}${release.year ? `, edição de ${release.year}` : ''}${release.label ? `, selo ${release.label}` : ''}, avaliação visual Goldmine mídia ${mediaCond} e capa ${sleeveCond}, disponível na loja Valdir Discos.`;

  const postingTips = [
    'Use a arte vertical 4:5 (1080×1350) no Feed: ela ocupa mais espaço na tela do celular.',
    'Adicione uma música oficial do próprio artista direto no áudio do post/Reels para ganhar alcance.',
    'Responda todos os comentários na primeira hora — isso multiplica a entrega do algoritmo.',
    'Publique nos Stories com enquete + resposta "QUERO" e salve no destaque "Disponíveis".',
    'Melhores horários costumam ser 11h30–13h e 18h30–21h (horário de Brasília).',
    'Prefira 10 a 15 hashtags bem direcionadas em vez de encher com tags genéricas.'
  ];

  return {
    barcode,
    priceFormatted,
    originalPriceFormatted,
    promoActive,
    formatLabel: formatInfo.badgeLabel,
    feedCaption,
    hookLine,
    pinnedComment,
    dmReply,
    altText,
    hashtags,
    carouselSlides,
    reelsScript,
    storiesSequence,
    postingTips
  };
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last.length > 3 && ctx.measureText(last + '…').width > maxWidth) {
      last = last.slice(0, -1);
    }
    const consumedWords = lines.join(' ').split(/\s+/).length;
    if (consumedWords < words.length) {
      lines[maxLines - 1] = last.replace(/[.,;:!?-]*$/, '') + '…';
    }
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function loadCoverImageSafe(rawSrc?: string): Promise<HTMLImageElement | null> {
  if (!rawSrc || !rawSrc.trim()) return null;
  const candidates: string[] = [];
  if (rawSrc.startsWith('data:')) {
    candidates.push(rawSrc);
  } else if (rawSrc.startsWith('http')) {
    candidates.push(getImageProxyUrl(rawSrc));
    candidates.push(rawSrc);
  } else {
    candidates.push(rawSrc);
  }

  for (const src of candidates) {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      const timer = setTimeout(() => resolve(null), 5000);
      el.onload = () => {
        clearTimeout(timer);
        resolve(el.naturalWidth > 0 ? el : null);
      };
      el.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      el.src = src;
    });
    if (img) return img;
  }
  return null;
}

/**
 * Generates a high-resolution, ready-to-post Instagram image card (PNG data URL)
 * in 4:5 (1080x1350), 1:1 (1080x1080), or 9:16 (1080x1920).
 */
export async function renderInstagramArtToCanvas(
  listing: InstagramListingInput,
  options: {
    ratio?: InstagramArtRatio;
    theme?: InstagramArtTheme;
    showPrice?: boolean;
    handle?: string;
    badgeText?: string;
  } = {}
): Promise<string> {
  const ratio = options.ratio || '4:5';
  const theme = options.theme || 'obsidian';
  const showPrice = options.showPrice ?? true;
  const handle = (options.handle || getSavedInstagramHandle()).replace(/^@/, '').trim() || DEFAULT_HANDLE;

  const width = 1080;
  const height = ratio === '1:1' ? 1080 : ratio === '9:16' ? 1920 : 1350;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const palette =
    theme === 'amber'
      ? {
          bgTop: '#1c1208',
          bgBottom: '#3d240d',
          cardBg: '#2b1809',
          accent: '#f59e0b',
          accentText: '#140c04',
          text: '#fef3c7',
          muted: '#d6b98b',
          border: 'rgba(245, 158, 11, 0.35)'
        }
      : theme === 'editorial'
      ? {
          bgTop: '#faf7f2',
          bgBottom: '#efe8db',
          cardBg: '#ffffff',
          accent: '#0f172a',
          accentText: '#ffffff',
          text: '#0f172a',
          muted: '#475569',
          border: 'rgba(15, 23, 42, 0.14)'
        }
      : {
          bgTop: '#09090b',
          bgBottom: '#181826',
          cardBg: '#12121d',
          accent: '#f43f5e',
          accentText: '#ffffff',
          text: '#ffffff',
          muted: '#cbd5e1',
          border: 'rgba(255, 255, 255, 0.14)'
        };

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative vinyl grooves
  ctx.save();
  ctx.strokeStyle = theme === 'editorial' ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 2;
  for (let r = 240; r <= 780; r += 34) {
    ctx.beginPath();
    ctx.arc(width - 90, 120, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  const coverRaw = listing.customImages?.[0] || listing.release.coverImage || '';
  const coverImg = await loadCoverImageSafe(coverRaw);

  const formatInfo = getListingFormatInfo(listing as any);
  const barcode = getCanonicalBarcode(listing);
  const priceNum = getListingSalePrice(listing);
  const priceFormatted = formatBrlPrice(priceNum);
  const promoActive = Boolean(listing.promoActive || listing.pricing?.promoActive);
  const badgeLabel = options.badgeText?.trim() || (promoActive ? (listing.promoBadge || 'OFERTA') : 'DISPONÍVEL');
  const mediaCond = listing.condition?.mediaCondition || 'VG+';
  const sleeveCond = listing.condition?.sleeveCondition || 'VG+';

  const padX = ratio === '9:16' ? 84 : 76;
  const topY = ratio === '9:16' ? 120 : 58;

  // Top Header Row: Store Name + Badge
  ctx.fillStyle = palette.text;
  ctx.font = '900 32px Inter, system-ui, sans-serif';
  ctx.fillText('VALDIR DISCOS', padX, topY + 28);

  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillStyle = palette.muted;
  ctx.fillText(`@${handle}`, padX, topY + 60);

  // Top right badge pill
  ctx.font = '900 22px Inter, system-ui, sans-serif';
  const badgeW = Math.max(180, ctx.measureText(badgeLabel.toUpperCase()).width + 52);
  drawRoundedRect(ctx, width - padX - badgeW, topY, badgeW, 56, 28);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.fillStyle = palette.accentText;
  ctx.textAlign = 'center';
  ctx.fillText(badgeLabel.toUpperCase(), width - padX - badgeW / 2, topY + 36);
  ctx.textAlign = 'left';

  // Album Cover Area
  const coverSize = ratio === '1:1' ? 540 : ratio === '9:16' ? 760 : 710;
  const coverX = Math.round((width - coverSize) / 2);
  const coverY = ratio === '1:1' ? 148 : ratio === '9:16' ? 280 : 165;

  // Soft shadow behind cover
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 45;
  ctx.shadowOffsetY = 22;
  drawRoundedRect(ctx, coverX, coverY, coverSize, coverSize, 32);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.restore();

  // Clip & draw cover image
  ctx.save();
  drawRoundedRect(ctx, coverX, coverY, coverSize, coverSize, 32);
  ctx.clip();
  if (coverImg) {
    const imgRatio = coverImg.width / coverImg.height;
    let drawW = coverSize;
    let drawH = coverSize;
    let drawX = coverX;
    let drawY = coverY;
    if (imgRatio > 1) {
      drawW = coverSize * imgRatio;
      drawX = coverX - (drawW - coverSize) / 2;
    } else if (imgRatio < 1) {
      drawH = coverSize / imgRatio;
      drawY = coverY - (drawH - coverSize) / 2;
    }
    ctx.drawImage(coverImg, drawX, drawY, drawW, drawH);
  } else {
    // Clean vinyl fallback graphic
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(coverX, coverY, coverSize, coverSize);
    ctx.beginPath();
    ctx.arc(coverX + coverSize / 2, coverY + coverSize / 2, coverSize * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = '#09090b';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(coverX + coverSize / 2, coverY + coverSize / 2, coverSize * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(coverX + coverSize / 2, coverY + coverSize / 2, coverSize * 0.025, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
  ctx.restore();

  // Subtle cover border
  drawRoundedRect(ctx, coverX, coverY, coverSize, coverSize, 32);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Format tag floating on cover bottom-left
  ctx.font = '900 22px Inter, system-ui, sans-serif';
  const fmtText = `${formatInfo.badgeLabel}${listing.release.year ? ` • ${listing.release.year}` : ''}`.toUpperCase();
  const fmtW = ctx.measureText(fmtText).width + 40;
  drawRoundedRect(ctx, coverX + 22, coverY + coverSize - 68, fmtW, 46, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.78)';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(fmtText, coverX + 42, coverY + coverSize - 37);

  // Typography block below cover
  let curY = coverY + coverSize + (ratio === '1:1' ? 56 : ratio === '9:16' ? 92 : 68);
  const contentW = width - padX * 2;

  ctx.fillStyle = palette.text;
  ctx.font = ratio === '1:1' ? '900 44px Inter, system-ui, sans-serif' : '900 54px Inter, system-ui, sans-serif';
  const artistLines = wrapCanvasText(ctx, (listing.release.artist || 'ARTISTA').toUpperCase(), contentW, 2);
  for (const line of artistLines) {
    ctx.fillText(line, padX, curY);
    curY += ratio === '1:1' ? 50 : 62;
  }

  ctx.fillStyle = palette.muted;
  ctx.font = ratio === '1:1' ? '700 32px Inter, system-ui, sans-serif' : '700 38px Inter, system-ui, sans-serif';
  const titleLines = wrapCanvasText(ctx, listing.release.title || 'Álbum', contentW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, padX, curY);
    curY += ratio === '1:1' ? 38 : 46;
  }

  // Meta pills row: Condition + Code + Price
  const metaY = curY + (ratio === '1:1' ? 18 : 28);
  const condText = `GOLDMINE ${mediaCond} / ${sleeveCond}`;
  ctx.font = '800 22px "JetBrains Mono", monospace';
  const condW = ctx.measureText(condText).width + 38;
  drawRoundedRect(ctx, padX, metaY, condW, 56, 14);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = palette.text;
  ctx.fillText(condText, padX + 19, metaY + 36);

  const codeText = barcode;
  const codeW = ctx.measureText(codeText).width + 34;
  if (padX + condW + 14 + codeW < width - padX) {
    drawRoundedRect(ctx, padX + condW + 14, metaY, codeW, 56, 14);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = palette.muted;
    ctx.fillText(codeText, padX + condW + 31, metaY + 36);
  }

  // Bottom bar (Price + CTA)
  const bottomBarH = ratio === '1:1' ? 92 : 126;
  const bottomY = height - bottomBarH - (ratio === '9:16' ? 140 : 48);
  drawRoundedRect(ctx, padX, bottomY, contentW, bottomBarH, 24);
  ctx.fillStyle = palette.accent;
  ctx.fill();

  ctx.fillStyle = palette.accentText;
  if (showPrice && priceNum > 0) {
    ctx.font = ratio === '1:1' ? '900 42px "JetBrains Mono", monospace' : '900 54px "JetBrains Mono", monospace';
    ctx.fillText(priceFormatted, padX + 36, bottomY + bottomBarH / 2 + (ratio === '1:1' ? 15 : 19));

    ctx.textAlign = 'right';
    ctx.font = ratio === '1:1' ? '800 22px Inter, system-ui, sans-serif' : '900 26px Inter, system-ui, sans-serif';
    ctx.fillText('COMENTA "QUERO" 💬', width - padX - 36, bottomY + bottomBarH / 2 + 8);
    ctx.textAlign = 'left';
  } else {
    ctx.textAlign = 'center';
    ctx.font = ratio === '1:1' ? '900 30px Inter, system-ui, sans-serif' : '900 36px Inter, system-ui, sans-serif';
    ctx.fillText('COMENTA "QUERO" • ENVIO P/ TODO BRASIL', width / 2, bottomY + bottomBarH / 2 + 12);
    ctx.textAlign = 'left';
  }

  // Subtle footer line
  ctx.fillStyle = palette.muted;
  ctx.font = '700 18px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  const footerText =
    ratio === '9:16'
      ? 'Higienizado • Plásticos novos • Avaliação visual Goldmine'
      : 'Higienizado • Plásticos novos • Embalagem blindada • Avaliação visual Goldmine';
  ctx.fillText(footerText, width / 2, height - (ratio === '9:16' ? 84 : 18));
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}
