import {
  DiscogsRelease,
  ConditionSelection,
  PricingConfig,
  ShopeeListing,
  MercadoLivreListing,
  Track
} from '../types';
import {
  getListingFormatInfo,
  buildOptimizedTitle,
  cleanDescriptionRedundancies,
  isVariousArtistsAlbum,
  cleanLocationCode
} from './formatHelper';

export const SHARED_API_BASE = 'https://ais-pre-luxxwujhvq6oypviuanbaa-89575650102.us-east1.run.app';

export function getImageProxyUrl(src: string): string {
  const base =
    typeof window !== 'undefined' && !window.location.origin.includes('run.app')
      ? SHARED_API_BASE
      : '';
  return `${base}/api/image-proxy?url=${encodeURIComponent(src)}`;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 7500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonSafe(
  url: string,
  options?: RequestInit,
  timeoutMs = 7500
): Promise<{ ok: boolean; data: any; isJson: boolean }> {
  try {
    const res = await fetchWithTimeout(url, options, timeoutMs);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return { ok: false, data: null, isJson: false };
    }
    const data = await res.json();
    return { ok: res.ok && data?.success !== false, data, isJson: true };
  } catch {
    return { ok: false, data: null, isJson: false };
  }
}

async function tryApiEndpoints<T>(
  path: string,
  options?: RequestInit,
  timeoutMs = 7500
): Promise<{ ok: boolean; data: T | null }> {
  const localAttempt = await fetchJsonSafe(path, options, timeoutMs);
  if (localAttempt.isJson && localAttempt.data) {
    return { ok: localAttempt.ok, data: localAttempt.data as T };
  }

  // When running on static host (e.g. Netlify valdirdiscos.com.br), /api/* serves index.html.
  // Probe shared backend briefly with a short timeout before falling back client-side.
  if (typeof window !== 'undefined' && !window.location.origin.includes('run.app')) {
    const remoteAttempt = await fetchJsonSafe(`${SHARED_API_BASE}${path}`, options, 3500);
    if (remoteAttempt.isJson && remoteAttempt.data) {
      return { ok: remoteAttempt.ok, data: remoteAttempt.data as T };
    }
  }

  return { ok: false, data: localAttempt.isJson ? (localAttempt.data as T) : null };
}

function mapDiscogsReleasePayload(data: any): DiscogsRelease {
  const artistsName =
    data.artists?.map((a: any) => String(a.name || '').replace(/\s*\(\d+\)\s*$/g, '')).filter(Boolean).join(', ') ||
    'Artista Desconhecido';
  const labelsName = data.labels?.map((l: any) => l.name).filter(Boolean).join(', ') || 'Independente';
  const catalogNo = data.labels?.map((l: any) => l.catno).filter(Boolean).join(', ') || 'N/A';

  const tracklist: Track[] = (data.tracklist || []).map((t: any) => {
    let trackArtist = '';
    if (t.artists && Array.isArray(t.artists) && t.artists.length > 0) {
      trackArtist = t.artists.map((a: any) => String(a.name || '').replace(/\s*\(\d+\)\s*$/g, '')).join(', ');
    }
    let cleanTitle = t.title || '';
    if (!trackArtist && (cleanTitle.includes(' - ') || cleanTitle.includes(' – ') || cleanTitle.includes(' — '))) {
      const parts = cleanTitle.split(/\s+[-–—]\s+/);
      if (parts.length >= 2) {
        trackArtist = parts[0].trim();
        cleanTitle = parts.slice(1).join(' - ').trim();
      }
    }
    return {
      position: t.position || '',
      title: cleanTitle || t.title || '',
      duration: t.duration || '',
      artist: trackArtist || undefined
    };
  });

  const coverImage =
    data.images?.[0]?.uri ||
    data.images?.[0]?.resource_url ||
    data.thumb ||
    '';

  return {
    id: String(data.id || `discogs_${Date.now()}`),
    title: data.title || 'Álbum',
    artist: artistsName,
    year: data.year ? String(data.year) : (data.released_year ? String(data.released_year) : ''),
    label: labelsName,
    catno: catalogNo,
    country: data.country || 'Brasil',
    genres: Array.isArray(data.genres) ? data.genres : [],
    styles: Array.isArray(data.styles) ? data.styles : [],
    formats: Array.isArray(data.formats)
      ? data.formats.map((f: any) => ({
          name: f.name || 'Vinyl',
          qty: f.qty || '1',
          descriptions: Array.isArray(f.descriptions) ? f.descriptions : []
        }))
      : [{ name: 'Vinyl', qty: '1', descriptions: ['LP', 'Album'] }],
    tracklist,
    coverImage,
    notes: data.notes || '',
    lowestPriceUsd: typeof data.lowest_price === 'number' ? data.lowest_price : undefined
  };
}

export function normalizeReleasePayload(raw: any): DiscogsRelease {
  const safeFormats = Array.isArray(raw?.formats) && raw.formats.length > 0
    ? raw.formats.map((f: any) => ({
        name: f?.name != null ? String(f.name) : 'Vinyl',
        qty: f?.qty != null ? String(f.qty) : '1',
        descriptions: Array.isArray(f?.descriptions)
          ? f.descriptions.map((d: any) => String(d ?? '')).filter(Boolean)
          : []
      }))
    : [{ name: 'Vinyl', qty: '1', descriptions: ['LP', 'Album'] }];

  const safeTracklist: Track[] = Array.isArray(raw?.tracklist)
    ? raw.tracklist.map((t: any) => ({
        position: t?.position != null ? String(t.position) : '',
        title: t?.title != null ? String(t.title) : '',
        duration: t?.duration != null ? String(t.duration) : '',
        ...(t?.artist ? { artist: String(t.artist) } : {})
      }))
    : [];

  return {
    id: String(raw?.id ?? `discogs_${Date.now()}`),
    title: typeof raw?.title === 'string'
      ? (raw.title || 'Álbum')
      : (raw?.title != null ? String(raw.title) : 'Álbum'),
    artist: typeof raw?.artist === 'string'
      ? (raw.artist || 'Artista Desconhecido')
      : (raw?.artist != null ? String(raw.artist) : 'Artista Desconhecido'),
    ...(raw?.artistId !== undefined && raw?.artistId !== null ? { artistId: raw.artistId } : {}),
    label: typeof raw?.label === 'string'
      ? (raw.label || 'Independente')
      : (raw?.label != null ? String(raw.label) : 'Independente'),
    catno: typeof raw?.catno === 'string'
      ? (raw.catno || 'N/A')
      : (raw?.catno != null ? String(raw.catno) : 'N/A'),
    year: raw?.year != null ? String(raw.year) : '',
    country: typeof raw?.country === 'string'
      ? (raw.country || 'Brasil')
      : (raw?.country != null ? String(raw.country) : 'Brasil'),
    genres: Array.isArray(raw?.genres) ? raw.genres.map((g: any) => String(g ?? '')).filter(Boolean) : [],
    styles: Array.isArray(raw?.styles) ? raw.styles.map((s: any) => String(s ?? '')).filter(Boolean) : [],
    formats: safeFormats,
    tracklist: safeTracklist,
    coverImage: typeof raw?.coverImage === 'string' ? raw.coverImage : '',
    notes: typeof raw?.notes === 'string' ? raw.notes : (raw?.notes != null ? String(raw.notes) : ''),
    ...(typeof raw?.lowestPriceUsd === 'number' ? { lowestPriceUsd: raw.lowestPriceUsd } : {}),
    ...(typeof raw?.isManual === 'boolean' ? { isManual: raw.isManual } : {}),
    ...(typeof raw?.artistBio === 'string' ? { artistBio: raw.artistBio } : {})
  };
}

const clientExtractCache = new Map<string, DiscogsRelease>();
const clientBioCache = new Map<string, {
  success: boolean;
  bio: string | null;
  realname?: string | null;
  profileImage?: string | null;
  artist?: string;
}>();

function extractSlugHint(rawUrl: string): string {
  try {
    const match = rawUrl.match(/(?:release|master)s?\/\d+-([^/?#]+)/i);
    if (!match?.[1]) return '';
    return decodeURIComponent(match[1]).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

export async function extractDiscogsResilient(payload: { url?: string; query?: string }): Promise<{
  success: boolean;
  release?: DiscogsRelease;
  error?: string;
}> {
  const safeUrl = typeof payload?.url === 'string' ? payload.url : String(payload?.url ?? '');
  const safeQuery = typeof payload?.query === 'string' ? payload.query : String(payload?.query ?? '');
  const rawKey = (safeUrl || safeQuery).trim().toLowerCase();
  if (rawKey && clientExtractCache.has(rawKey)) {
    return { success: true, release: clientExtractCache.get(rawKey)! };
  }

  const cacheAndReturn = (rel: any) => {
    const normalized = normalizeReleasePayload(rel);
    if (rawKey) {
      if (clientExtractCache.size > 200) {
        const oldest = clientExtractCache.keys().next().value;
        if (oldest) clientExtractCache.delete(oldest);
      }
      clientExtractCache.set(rawKey, normalized);
    }
    return { success: true, release: normalized };
  };

  const apiResult = await tryApiEndpoints<any>('/api/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: safeUrl || undefined, query: safeQuery || undefined })
  }, 12000);

  if (apiResult.ok && apiResult.data?.release) {
    return cacheAndReturn(apiResult.data.release);
  }

  // Client-side direct public Discogs API fallback (supports release URL, master URL, r12345, m12345, release ID)
  if (payload.url) {
    const cleanUrl = payload.url.trim();
    const releaseMatch = cleanUrl.match(/(?:release|releases)\/(\d+)/i) || cleanUrl.match(/^\s*\[?r(\d+)\]?\s*$/i);
    const masterMatch = cleanUrl.match(/(?:master|masters)\/(\d+)/i) || cleanUrl.match(/^\s*\[?m(\d+)\]?\s*$/i);
    const directIdMatch = cleanUrl.match(/^\s*(\d+)\s*$/);

    let releaseId = releaseMatch?.[1] || directIdMatch?.[1] || '';

    if (!releaseId && masterMatch?.[1]) {
      try {
        const masterRes = await fetchWithTimeout(`https://api.discogs.com/masters/${masterMatch[1]}`, {
          headers: { Accept: 'application/json' }
        }, 4500);
        if (masterRes.ok) {
          const masterData = await masterRes.json();
          if (masterData.main_release) {
            releaseId = String(masterData.main_release);
          }
        }
      } catch {}
    }

    if (releaseId) {
      try {
        const relRes = await fetchWithTimeout(`https://api.discogs.com/releases/${releaseId}`, {
          headers: { Accept: 'application/json' }
        }, 4500);
        if (relRes.ok) {
          const relJson = await relRes.json();
          return cacheAndReturn(mapDiscogsReleasePayload(relJson));
        }
      } catch {}

      try {
        const mbLinkRes = await fetchWithTimeout(
          `https://musicbrainz.org/ws/2/url?resource=${encodeURIComponent(`https://www.discogs.com/release/${releaseId}`)}&inc=release-rels&fmt=json`,
          { headers: { Accept: 'application/json' } },
          4000
        );
        if (mbLinkRes.ok) {
          const mbLinkJson = await mbLinkRes.json();
          const linked = (mbLinkJson?.relations || []).find((r: any) => r?.release?.id)?.release;
          if (linked) {
            return cacheAndReturn({
              id: releaseId,
              title: linked.title || `Edição Discogs #${releaseId}`,
              artist: linked['artist-credit']?.map((a: any) => a.name).filter(Boolean).join(', ') || 'Artista',
              year: linked.date ? String(linked.date).slice(0, 4) : '',
              label: 'Independente',
              catno: 'N/A',
              country: linked.country || 'Brasil',
              genres: [],
              styles: [],
              formats: [{ name: 'Vinyl', qty: '1', descriptions: ['LP', 'Album'] }],
              tracklist: [],
              coverImage: linked.id ? `https://coverartarchive.org/release/${linked.id}/front-500` : '',
              notes: 'Metadados obtidos via catálogo MusicBrainz.'
            });
          }
        }
      } catch {}
    }

    // If URL has a descriptive slug, try MusicBrainz or create an instant editable draft instead of failing
    const slugHint = extractSlugHint(cleanUrl);
    if (slugHint) {
      try {
        const mbUrl = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(slugHint)}&limit=1&fmt=json`;
        const mbRes = await fetchWithTimeout(mbUrl, { headers: { Accept: 'application/json' } }, 4000);
        if (mbRes.ok) {
          const mbJson = await mbRes.json();
          const first = mbJson?.releases?.[0];
          if (first) {
            const artist = first['artist-credit']?.map((a: any) => a.name).filter(Boolean).join(', ') || 'Artista';
            const title = first.title || slugHint;
            return cacheAndReturn({
              id: releaseId || `mb_${first.id || Date.now()}`,
              title,
              artist,
              year: first.date ? String(first.date).slice(0, 4) : '',
              label: first['label-info']?.[0]?.label?.name || 'Independente',
              catno: first['label-info']?.[0]?.['catalog-number'] || 'N/A',
              country: first.country || 'Brasil',
              genres: [],
              styles: [],
              formats: [{ name: 'Vinyl', qty: '1', descriptions: ['LP', 'Album'] }],
              tracklist: [],
              coverImage: first.id ? `https://coverartarchive.org/release/${first.id}/front-500` : '',
              notes: 'Metadados obtidos via catálogo MusicBrainz.'
            });
          }
        }
      } catch {}

      const parts = slugHint.split(/\s+[-–—]\s+/);
      const words = slugHint.split(/\s+/).filter(Boolean);
      return cacheAndReturn({
        id: releaseId || `discogs_${Date.now()}`,
        title: parts.length >= 2 ? parts.slice(1).join(' - ').trim() : (words.length >= 3 ? words.slice(2).join(' ') : slugHint),
        artist: parts.length >= 2 ? parts[0].trim() : (words.length >= 3 ? words.slice(0, 2).join(' ') : (words[0] || 'Artista')),
        year: '',
        label: 'Independente',
        catno: 'N/A',
        country: 'Brasil',
        genres: [],
        styles: [],
        formats: [{ name: 'Vinyl', qty: '1', descriptions: ['LP', 'Album'] }],
        tracklist: [],
        coverImage: '',
        notes: 'Discogs momentaneamente congestionado — pré-preenchido pelo link para edição rápida.',
        isManual: true
      });
    }
  }

  // Client-side MusicBrainz search fallback for query searches (or text typed in URL field)
  const searchQuery = payload.query || (!/^https?:\/\//i.test(payload.url || '') && !/discogs\.com/i.test(payload.url || '') && !/^\s*(\[?[rm]?\d+\]?)\s*$/i.test(payload.url || '') ? payload.url : '');
  if (searchQuery) {
    try {
      const mbUrl = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(searchQuery)}&limit=1&fmt=json`;
      const mbRes = await fetchWithTimeout(mbUrl, { headers: { Accept: 'application/json' } }, 4500);
      if (mbRes.ok) {
        const mbJson = await mbRes.json();
        const first = mbJson?.releases?.[0];
        if (first) {
          const artist =
            first['artist-credit']?.map((a: any) => a.name).filter(Boolean).join(', ') ||
            searchQuery.split('-')[0]?.trim() ||
            'Artista';
          const title = first.title || searchQuery.split('-').slice(1).join('-').trim() || searchQuery;
          const coverImage = first.id
            ? `https://coverartarchive.org/release/${first.id}/front-500`
            : '';
          return cacheAndReturn({
            id: `mb_${first.id || Date.now()}`,
            title,
            artist,
            year: first.date ? String(first.date).slice(0, 4) : '',
            label: first['label-info']?.[0]?.label?.name || 'Independente',
            catno: first['label-info']?.[0]?.['catalog-number'] || 'N/A',
            country: first.country || 'Brasil',
            genres: [],
            styles: [],
            formats: [{ name: 'Vinyl', qty: '1', descriptions: ['LP', 'Album'] }],
            tracklist: [],
            coverImage,
            notes: 'Metadados obtidos via catálogo MusicBrainz.'
          });
        }
      }
    } catch {}

    // Last-resort clean programmatic draft so query registration never fails
    const parts = searchQuery.split(/\s+[-–—]\s+/);
    const artist = parts.length >= 2 ? parts[0].trim() : 'Artista';
    const title = parts.length >= 2 ? parts.slice(1).join(' - ').trim() : searchQuery.trim();
    return cacheAndReturn({
      id: `manual_${Date.now()}`,
      title,
      artist,
      year: '',
      label: 'Independente',
      catno: 'N/A',
      country: 'Brasil',
      genres: ['Música'],
      styles: [],
      formats: [{ name: 'Vinyl', qty: '1', descriptions: ['LP', 'Album'] }],
      tracklist: [],
      coverImage: '',
      notes: 'Rascunho criado localmente para edição rápida.'
    });
  }

  return {
    success: false,
    error:
      apiResult.data?.error ||
      'Não foi possível extrair os metadados do link do Discogs. Tente usar o link completo ou a aba "Pesquisa Inteligente por Nome".'
  };
}

export function buildLocalMarketplaceAds(params: {
  release: DiscogsRelease;
  condition: ConditionSelection;
  pricing: PricingConfig;
  drawer?: string;
  isGarimpo?: boolean;
  garimpoDetails?: string;
}): { shopee: ShopeeListing; mercadolivre: MercadoLivreListing } {
  const release = normalizeReleasePayload(params.release);
  const condition = params.condition || ({ mediaCondition: 'VG+', mediaDetails: '', sleeveCondition: 'VG+', sleeveDetails: '' } as ConditionSelection);
  const pricing = params.pricing || ({ basePriceBrl: 0, directPrice: 0, mode: 'direct' } as PricingConfig);
  const { drawer, isGarimpo, garimpoDetails } = params;
  const formatInfo = getListingFormatInfo(release);
  const cleanDrawer = cleanLocationCode(drawer);
  const price =
    pricing.mode === 'direct' || !pricing.mode
      ? pricing.directPrice && pricing.directPrice > 0
        ? pricing.directPrice
        : (pricing.basePriceBrl || 0)
      : (pricing.basePriceBrl || 0);

  const isOnlySleeve = condition.mediaCondition === 'SEM_DISCO';
  const isOnlyMedia = condition.sleeveCondition === 'SEM_CAPA';
  const isMint = condition.mediaCondition === 'M' || condition.sleeveCondition === 'SS';
  const isVA = isVariousArtistsAlbum(release);

  let featuredVaArtists = '';
  if (isVA && Array.isArray(release.tracklist) && release.tracklist.length > 0) {
    const uniqueArtists = Array.from(
      new Set(
        release.tracklist
          .map(t => String(t?.artist || '').trim())
          .filter(a => a && !/various|v[áa]rios|colet[âa]nea/i.test(a))
      )
    ).slice(0, 4);
    if (uniqueArtists.length > 0) {
      featuredVaArtists = uniqueArtists.join(', ');
    }
  }

  const shopeeTitle = buildOptimizedTitle({
    artist: isVA && featuredVaArtists ? featuredVaArtists : release.artist,
    title: release.title,
    formatType: formatInfo.type,
    drawer: cleanDrawer,
    platform: 'shopee',
    isOnlySleeve,
    isOnlyMedia,
    isMint,
    year: release.year
  });

  const mlTitle = buildOptimizedTitle({
    artist: isVA && featuredVaArtists ? featuredVaArtists : release.artist,
    title: release.title,
    formatType: formatInfo.type,
    drawer: cleanDrawer,
    platform: 'mercadolivre',
    isOnlySleeve,
    isOnlyMedia,
    isMint,
    year: release.year
  });

  const trackLines = (release.tracklist || [])
    .slice(0, 24)
    .map(t => {
      const pos = t?.position ? `${t.position}. ` : '';
      const art = t?.artist ? `${t.artist} - ` : '';
      const dur = t?.duration ? ` (${t.duration})` : '';
      return `${pos}${art}${t?.title || ''}${dur}`;
    });

  const rawDescription = [
    cleanDrawer ? `📍 **[${cleanDrawer}]**\n` : '',
    `📷 fotos originais do produto\n`,
    `🎵 **Álbum:** ${release.title}`,
    !isVA ? `🎤 **Artista:** ${release.artist}` : featuredVaArtists ? `🎤 **Artistas em Destaque:** ${featuredVaArtists}` : '',
    release.year ? `📅 **Ano:** ${release.year}` : '',
    release.label ? `🏷️ **Selo / Gravadora:** ${release.label}${release.catno && release.catno !== 'N/A' ? ` (${release.catno})` : ''}` : '',
    `💿 **Formato:** ${formatInfo.fullLabel}`,
    `\n🔍 **AVALIAÇÃO VISUAL PADRÃO INTERNACIONAL GOLDMINE (Sob Luz Forte):**`,
    `• Mídia: ${condition.mediaCondition || 'VG+'}${condition.mediaDetails ? ` — ${condition.mediaDetails}` : ''}`,
    `• Capa: ${condition.sleeveCondition || 'VG+'}${condition.sleeveDetails ? ` — ${condition.sleeveDetails}` : ''}`,
    condition.hasInsert ? `• Encarte: ${condition.insertDetails || 'Incluso'}` : '',
    isGarimpo ? `\n🔥 **Sessão Garimpo & Oportunidades:** ${garimpoDetails || 'Oportunidade especial para colecionadores.'}` : '',
    trackLines.length > 0 ? `\n🎶 **Faixas do Disco:**\n${trackLines.join('\n')}` : '',
    release.notes ? `\nℹ️ **Observações:**\n${release.notes}` : '',
    `\n📦 **DIFERENCIAL DE ENVIO VALDIR DISCOS:**\n• Higienização profissional cuidadosa e avaliação visual criteriosa sob luz forte no padrão internacional Goldmine;\n• Plásticos protetores novos (interno e externo de alta micragem) inclusos;\n• Embalagem blindada reforçada sob medida com papelão duplo e plástico bolha extra para envio seguro.`
  ]
    .filter(Boolean)
    .join('\n');

  const description = cleanDescriptionRedundancies(rawDescription);

  const shopee: ShopeeListing = {
    title: shopeeTitle,
    description,
    suggestedPrice: price,
    hashtags: [
      '#valdirdiscos',
      '#vinil',
      '#discodevinil',
      '#colecionadores',
      ...(isGarimpo ? ['#garimpo', '#promocao'] : [])
    ]
  };

  const mercadolivre: MercadoLivreListing = {
    title: mlTitle,
    description,
    suggestedPrice: price
  };

  return { shopee, mercadolivre };
}

export async function generateAllAdsResilient(payload: {
  release: DiscogsRelease;
  condition: ConditionSelection;
  pricing: PricingConfig;
  drawer?: string;
  isGarimpo?: boolean;
  garimpoDetails?: string;
}): Promise<{ success: boolean; shopee: ShopeeListing; mercadolivre: MercadoLivreListing; fallback?: boolean }> {
  const safePayload = {
    ...payload,
    release: normalizeReleasePayload(payload.release)
  };
  const apiResult = await tryApiEndpoints<any>('/api/generate-all', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(safePayload)
  }, 7500);

  if (apiResult.ok && apiResult.data?.shopee && apiResult.data?.mercadolivre) {
    return {
      success: true,
      shopee: apiResult.data.shopee,
      mercadolivre: apiResult.data.mercadolivre
    };
  }

  const localAds = buildLocalMarketplaceAds(safePayload);
  return {
    success: true,
    ...localAds,
    fallback: true
  };
}

export async function fetchArtistBioResilient(
  artistName: string,
  artistId?: string | number,
  discogsOnly?: boolean
): Promise<{
  success: boolean;
  bio: string | null;
  realname?: string | null;
  profileImage?: string | null;
  artist?: string;
}> {
  if (!artistName || /various|v[áa]rios|colet[âa]nea/i.test(artistName)) {
    return { success: true, bio: null };
  }

  const cacheKey = `${artistId || ''}:${artistName.trim().toLowerCase()}`;
  if (clientBioCache.has(cacheKey)) {
    return clientBioCache.get(cacheKey)!;
  }

  const idQuery = artistId ? `&artistId=${encodeURIComponent(String(artistId))}` : '';
  const discogsParam = discogsOnly ? '&discogsOnly=true' : '';
  const path = `/api/artist-bio?artist=${encodeURIComponent(artistName.trim())}${idQuery}${discogsParam}`;

  const apiResult = await tryApiEndpoints<any>(path, undefined, 5000);
  if (apiResult.ok && apiResult.data) {
    const out = {
      success: true,
      bio: apiResult.data.bio || null,
      realname: apiResult.data.realname || null,
      profileImage: apiResult.data.profileImage || null,
      artist: apiResult.data.artist || artistName
    };
    clientBioCache.set(cacheKey, out);
    return out;
  }

  // Fallback directly to Discogs public artist endpoint when artistId is known
  if (artistId && /^\d+$/.test(String(artistId))) {
    try {
      const res = await fetchWithTimeout(`https://api.discogs.com/artists/${artistId}`, {
        headers: { Accept: 'application/json' }
      }, 4500);
      if (res.ok) {
        const detail = await res.json();
        const profile = String(detail.profile || '')
          .replace(/\[a=([^\]]+)\]/g, '$1')
          .replace(/\[url=[^\]]+\]([^\[]+)\[\/url\]/g, '$1')
          .replace(/\[\/?(url|b|i|u|quote|s)\]/g, '')
          .replace(/\[[almr]=?\d*\]/gi, '')
          .trim();
        const out = {
          success: true,
          bio: profile || null,
          realname: detail.realname || null,
          profileImage: detail.images?.[0]?.uri || null,
          artist: detail.name || artistName
        };
        clientBioCache.set(cacheKey, out);
        return out;
      }
    } catch {}
  }

  return { success: true, bio: null };
}

export async function enrichVaArtistsResilient(payload: {
  albumTitle: string;
  albumArtist: string;
  tracklist: Track[];
}): Promise<{ success: boolean; tracklist: Track[]; note?: string; error?: string }> {
  const apiResult = await tryApiEndpoints<any>('/api/enrich-va-artists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (apiResult.ok && Array.isArray(apiResult.data?.tracklist)) {
    return {
      success: true,
      tracklist: apiResult.data.tracklist,
      note: apiResult.data.note
    };
  }

  const fallbackTracks = payload.tracklist.map((t) => {
    let art = t.artist ? t.artist.trim() : '';
    let title = t.title ? t.title.trim() : '';

    if (!art && (title.includes(' - ') || title.includes(' – ') || title.includes(' — '))) {
      const parts = title.split(/\s+[-–—]\s+/);
      if (parts.length >= 2) {
        art = parts[0].trim();
        title = parts.slice(1).join(' - ').trim();
      }
    }

    return {
      position: t.position || '',
      title: title || t.title,
      artist: art || t.artist || '',
      duration: t.duration || '03:30'
    };
  });

  return {
    success: true,
    tracklist: fallbackTracks,
    note: 'Faixas organizadas localmente no formato Artista - Música.'
  };
}
