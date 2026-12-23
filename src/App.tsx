/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Disc, 
  Music, 
  Video, 
  FileAudio, 
  DollarSign, 
  Clipboard, 
  Check, 
  RotateCcw, 
  History, 
  Plus, 
  Trash2, 
  AlertTriangle, 
  Sparkles, 
  Save, 
  ExternalLink,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Info,
  HelpCircle,
  ArrowRight,
  RefreshCw,
  Camera,
  Download,
  Image,
  Upload,
  X,
  Database,
  User,
  ShoppingBag,
  Heart,
  FileText,
  ListMusic,
  CheckCircle,
  Loader2,
  Globe,
  QrCode,
  Store,
  Scan,
  Tag,
  Printer,
  Flame,
  Star,
  HardDrive,
  Cloud,
  Zap,
  Package,
  Instagram
} from 'lucide-react';

import { DiscogsRelease, ConditionSelection, PricingConfig, SavedListing, ShopeeListing, MercadoLivreListing, Customer, DJPlaylist, SalesChannel, SavedLabel, CartItem, PhysicalSaleOrder, LabelFormatType, DigitalAlbumProduct, StorageProviderConfig } from './types';
import { DIGITAL_ALBUM_PRODUCTS, DEFAULT_STORAGE_PROVIDERS } from './data/digitalMusicData';
import { IntranetAuthModal } from './components/IntranetAuthModal';
import { useCustomerAuth } from './context/CustomerAuthContext';
import { getSalesChannelMeta, getCanonicalBarcode, getListingSalePrice } from './utils/qrcode';
import { detectReleaseParticularities, cleanLocationCode, cleanTitleRedundancies, buildOptimizedTitle, cleanDescriptionRedundancies, isImportedCountry, getImportTag } from './utils/formatHelper';
import { extractDiscogsResilient, generateAllAdsResilient, fetchArtistBioResilient, buildLocalMarketplaceAds, normalizeReleasePayload, findAlbumCoverResilient } from './utils/apiFallback';
import { CoverArtImg } from './components/CoverArtImg';
import { SEED_LISTINGS } from './data/seedListings';

const DigitalMusicManager = lazy(() => import('./components/DigitalMusicManager').then(m => ({ default: m.DigitalMusicManager })));
const MarketplaceIntegrationHub = lazy(() => import('./components/MarketplaceIntegrationHub').then(m => ({ default: m.MarketplaceIntegrationHub })));
const BarcodeQrScannerModal = lazy(() => import('./components/BarcodeQrScannerModal').then(m => ({ default: m.BarcodeQrScannerModal })));
const StoreOmnichannelManager = lazy(() => import('./components/StoreOmnichannelManager').then(m => ({ default: m.StoreOmnichannelManager })));
const PhysicalStorePos = lazy(() => import('./components/PhysicalStorePos').then(m => ({ default: m.PhysicalStorePos })));
const PosCartDrawer = lazy(() => import('./components/PosCartDrawer').then(m => ({ default: m.PosCartDrawer })));
const DiscQRCodeModal = lazy(() => import('./components/DiscQRCodeModal').then(m => ({ default: m.DiscQRCodeModal })));
const ThermalPrintModal = lazy(() => import('./components/ThermalPrintModal').then(m => ({ default: m.ThermalPrintModal })));
const InstagramAdModal = lazy(() => import('./components/InstagramAdModal').then(m => ({ default: m.InstagramAdModal })));
const PublicStorefront = lazy(() => import('./components/PublicStorefront').then(m => ({ default: m.PublicStorefront })));
const OnlineOrdersIntranetTab = lazy(() => import('./components/OnlineOrdersIntranetTab').then(m => ({ default: m.OnlineOrdersIntranetTab })));
const UnderConstructionPage = lazy(() => import('./components/UnderConstructionPage').then(m => ({ default: m.UnderConstructionPage })));

function persistListingsCacheSafe(items: SavedListing[]) {
  try {
    const compact = items.map(item => {
      const hasDataCustom = item.customImages?.some(img => img?.startsWith('data:'));
      const hasDataCover = item.release?.coverImage?.startsWith('data:');
      if (!hasDataCustom && !hasDataCover) return item;
      const safeCustom = item.customImages?.filter(img => !img.startsWith('data:'));
      return {
        ...item,
        customImages: safeCustom && safeCustom.length > 0 ? safeCustom : undefined,
        release: hasDataCover ? { ...item.release, coverImage: undefined } : item.release
      };
    });
    localStorage.setItem('valdir_shopee_listings', JSON.stringify(compact));
  } catch (err) {
    console.warn('LocalStorage cache skip (quota limit):', err);
  }
}

// Country import helpers imported from ./utils/formatHelper
import { SleeveMediaConditionSelector } from './components/SleeveMediaConditionSelector';
import { PricingCalculator } from './components/PricingCalculator';
import { TracklistViewer } from './components/TracklistViewer';
import { DiscDescriptionEditor } from './components/DiscDescriptionEditor';
import { UserHeaderBadge } from './components/UserHeaderBadge';
import { AdminPinOverrideModal } from './components/AdminPinOverrideModal';
import { useLogos } from './hooks/useLogos';

const ManualRegistrationForm = lazy(() => import('./components/ManualRegistrationForm').then(m => ({ default: m.ManualRegistrationForm })));
const LoteRegistrationForm = lazy(() => import('./components/LoteRegistrationForm').then(m => ({ default: m.LoteRegistrationForm })));
const OrganizedCatalog = lazy(() => import('./components/OrganizedCatalog').then(m => ({ default: m.OrganizedCatalog })));
const CustomersManager = lazy(() => import('./components/CustomersManager').then(m => ({ default: m.CustomersManager })));
const DjPlaylists = lazy(() => import('./components/DjPlaylists').then(m => ({ default: m.DjPlaylists })));
const UserAccessManagerModal = lazy(() => import('./components/UserAccessManagerModal').then(m => ({ default: m.UserAccessManagerModal })));
const LogoUploadModal = lazy(() => import('./components/LogoUploadModal').then(m => ({ default: m.LogoUploadModal })));
import { useAuth, ROLE_LABELS } from './context/AuthContext';
import { GOLDMINE_CONDITIONS, DEFAULT_PRICING } from './constants';
import { db, collection, getDocs, setDoc, doc, deleteDoc, query, stripUndefined } from './firebase';

export default function App() {
  // Authorization & Permissions State
  const { currentUser, userRole, permissions, isStaff, isMasterAdmin } = useAuth();
  const { logoBadge, logoColor, logoBw } = useLogos();
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [isIntranetAuthModalOpen, setIsIntranetAuthModalOpen] = useState(false);
  const [isLogoUploadModalOpen, setIsLogoUploadModalOpen] = useState(false);
  const [pinOverrideModal, setPinOverrideModal] = useState<{
    isOpen: boolean;
    title: string;
    requiredRole?: string;
    onSuccess: () => void;
  }>({
    isOpen: false,
    title: '',
    onSuccess: () => {}
  });

  // Guard action helper
  const requestGuardedAction = (
    allowed: boolean,
    action: () => void,
    title: string,
    requiredRole: string = 'Administrador'
  ) => {
    if (allowed) {
      action();
    } else {
      setPinOverrideModal({
        isOpen: true,
        title,
        requiredRole,
        onSuccess: action
      });
    }
  };

  // App Mode ('storefront' = public e-commerce for customers, 'intranet' = internal store POS & backoffice)
  const [appMode, setAppMode] = useState<'storefront' | 'intranet'>('storefront');

  // Maintenance / Under Construction Mode for domain stability & WhatsApp direct sales (Loja aberta por padrão)
  const [maintenanceMode, setMaintenanceMode] = useState<boolean>(() => {
    try {
      // Limpar chave legada temporária para garantir que a loja volte ao ar imediatamente
      const legacy = localStorage.getItem('valdir_maintenance_mode');
      if (legacy === 'true') {
        localStorage.removeItem('valdir_maintenance_mode');
      }
      const stored = localStorage.getItem('valdir_maintenance_mode_active');
      return stored === 'true';
    } catch {
      return false;
    }
  });
  const [previewStorefrontOverride, setPreviewStorefrontOverride] = useState<boolean>(false);

  // Auto-detect URL shortcuts like #cadastro, #intranet, ?cadastro=1, or ?scan=<barcode> (from printed QR Link!)
  useEffect(() => {
    const handleUrlRoute = () => {
      try {
        const hash = (window.location.hash || '').toLowerCase();
        const search = (window.location.search || '').toLowerCase();
        const params = new URLSearchParams(window.location.search || '');
        const scanParam = params.get('scan') || params.get('codigo') || params.get('qr');

        if (scanParam) {
          setAppMode('intranet');
          setMainTab('store_pos');
          setInitialScannerCode(scanParam.trim());
          if (isStaff) {
            setIsScannerOpen(true);
          } else {
            setIsIntranetAuthModalOpen(true);
          }
          // Clean query param so reloads don't re-open endlessly
          try {
            const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
            window.history.replaceState({}, '', cleanUrl);
          } catch {}
          return;
        }

        if (
          hash.includes('cadastro') || 
          search.includes('cadastro') || 
          hash.includes('anunciar') || 
          hash.includes('intranet') || 
          search.includes('intranet') || 
          search.includes('admin')
        ) {
          setAppMode('intranet');
          setMainTab('announce');
          if (!isStaff) {
            setIsIntranetAuthModalOpen(true);
          }
        }
      } catch {}
    };
    handleUrlRoute();
    window.addEventListener('hashchange', handleUrlRoute);
    return () => window.removeEventListener('hashchange', handleUrlRoute);
  }, [isStaff]);

  // Main Tab Navigation (defaults to 'announce' for fastest daily extraction & listing)
  const [mainTab, setMainTab] = useState<'store_pos' | 'online_orders' | 'marketplaces' | 'digital_storage' | 'announce' | 'catalog' | 'omnichannel' | 'playlists' | 'clients'>('announce');
  const [showMoreTabs, setShowMoreTabs] = useState(false);
  const { customerOrders } = useCustomerAuth();
  const [salesOrders, setSalesOrders] = useState<PhysicalSaleOrder[]>([]);

  // Digital Albums & Cloud Storage Providers State
  const [digitalAlbums, setDigitalAlbums] = useState<DigitalAlbumProduct[]>(() => {
    try {
      const stored = localStorage.getItem('valdir_digital_albums_v1');
      return stored ? JSON.parse(stored) : DIGITAL_ALBUM_PRODUCTS;
    } catch {
      return DIGITAL_ALBUM_PRODUCTS;
    }
  });

  const [storageProviders, setStorageProviders] = useState<StorageProviderConfig[]>(() => {
    try {
      const stored = localStorage.getItem('valdir_storage_providers_v1');
      return stored ? JSON.parse(stored) : DEFAULT_STORAGE_PROVIDERS;
    } catch {
      return DEFAULT_STORAGE_PROVIDERS;
    }
  });

  // Load Digital Albums & Storage Providers ONLY when needed (keeps initial boot fast)
  useEffect(() => {
    if (appMode !== 'intranet' || !isStaff || mainTab !== 'digital_storage') return;
    let active = true;
    const fetchDigitalData = async () => {
      try {
        const [albSnap, provSnap] = await Promise.all([
          getDocs(query(collection(db, 'digital_albums'))),
          getDocs(query(collection(db, 'storage_providers')))
        ]);
        if (!active) return;
        const fbAlbums: DigitalAlbumProduct[] = [];
        albSnap.forEach((docSnap) => fbAlbums.push({ id: docSnap.id, ...docSnap.data() } as DigitalAlbumProduct));
        if (fbAlbums.length > 0) {
          setDigitalAlbums(fbAlbums);
          try { localStorage.setItem('valdir_digital_albums_v1', JSON.stringify(fbAlbums)); } catch {}
        }
        const fbProviders: StorageProviderConfig[] = [];
        provSnap.forEach((docSnap) => fbProviders.push({ id: docSnap.id, ...docSnap.data() } as StorageProviderConfig));
        if (fbProviders.length > 0) {
          setStorageProviders(fbProviders);
          try { localStorage.setItem('valdir_storage_providers_v1', JSON.stringify(fbProviders)); } catch {}
        }
      } catch (err) {
        console.warn('Aviso: Operando em cache local para música digital:', err);
      }
    };
    fetchDigitalData();
    return () => { active = false; };
  }, [appMode, isStaff, mainTab]);

  const handleSaveDigitalAlbum = async (album: DigitalAlbumProduct) => {
    setDigitalAlbums(prev => {
      const filtered = prev.filter(a => a.id !== album.id);
      const updated = [album, ...filtered];
      try {
        localStorage.setItem('valdir_digital_albums_v1', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setSuccessMsg(`✓ Álbum digital "${album.title}" salvo com sucesso!`);

    try {
      const cleaned = JSON.parse(JSON.stringify(album));
      await setDoc(doc(db, 'digital_albums', album.id), cleaned);
    } catch (err) {
      console.warn('Aviso: Álbum salvo no cache local (sync pendente):', err);
    }
  };

  const handleDeleteDigitalAlbum = async (albumId: string) => {
    setDigitalAlbums(prev => {
      const updated = prev.filter(a => a.id !== albumId);
      try {
        localStorage.setItem('valdir_digital_albums_v1', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setSuccessMsg('Álbum digital excluído.');

    try {
      await deleteDoc(doc(db, 'digital_albums', albumId));
    } catch (err) {
      console.warn('Aviso: Álbum excluído localmente:', err);
    }
  };

  const handleSaveStorageProvider = async (provider: StorageProviderConfig) => {
    setStorageProviders(prev => {
      let updated = prev.filter(p => p.id !== provider.id);
      if (provider.isDefault) {
        updated = updated.map(p => ({ ...p, isDefault: false }));
      }
      const combined = [provider, ...updated];
      try {
        localStorage.setItem('valdir_storage_providers_v1', JSON.stringify(combined));
      } catch {}
      return combined;
    });
    setSuccessMsg(`✓ Conexão de storage "${provider.name}" salva!`);

    try {
      const cleaned = JSON.parse(JSON.stringify(provider));
      await setDoc(doc(db, 'storage_providers', provider.id), cleaned);
    } catch (err) {
      console.warn('Aviso: Provedor salvo no cache local:', err);
    }
  };

  const handleDeleteStorageProvider = async (providerId: string) => {
    setStorageProviders(prev => {
      const updated = prev.filter(p => p.id !== providerId);
      try {
        localStorage.setItem('valdir_storage_providers_v1', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setSuccessMsg('Conexão de storage removida.');

    try {
      await deleteDoc(doc(db, 'storage_providers', providerId));
    } catch (err) {
      console.warn('Aviso: Provedor excluído localmente:', err);
    }
  };

  // Omnichannel & Scanner Modals
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [initialScannerCode, setInitialScannerCode] = useState<string | undefined>(undefined);
  const [activeSalesChannels, setActiveSalesChannels] = useState<SalesChannel[]>([
    'physical_store',
    'online_store',
    'shopee',
    'mercadolivre'
  ]);

  // Global USB Barcode Reader Wedge Listener
  // Hardware barcode guns simulate very fast keystrokes (<50ms per char) followed by Enter.
  useEffect(() => {
    let keyBuffer = '';
    let lastKeyTime = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      const now = Date.now();
      if (now - lastKeyTime > 150) {
        keyBuffer = '';
      }
      lastKeyTime = now;

      if (e.key === 'Enter') {
        if (keyBuffer.trim().length >= 3) {
          const scannedCode = keyBuffer.trim();
          keyBuffer = '';
          setInitialScannerCode(scannedCode);
          setIsScannerOpen(true);
        }
      } else if (e.key.length === 1) {
        keyBuffer += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // POS / Cart State & Saved Labels
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const stored = localStorage.getItem('valdir_active_cart_v1');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [savedLabels, setSavedLabels] = useState<SavedLabel[]>([]);

  // DJ Playlists State
  const [playlists, setPlaylists] = useState<DJPlaylist[]>([]);

  // Customer State
  const [customers, setCustomers] = useState<Customer[]>([]);

  // Navigation / Extraction Tab State
  const [activeTab, setActiveTab] = useState<'url' | 'manual' | 'custom_manual' | 'batch' | 'lote'>('url');

  // Batch extraction states
  const [batchText, setBatchText] = useState('');
  const [isProcessingBatch, setIsProcessingBatch] = useState(false);
  const [batchItems, setBatchItems] = useState<{
    id: string;
    input: string;
    status: 'pending' | 'processing' | 'completed' | 'error';
    error?: string;
    artistAlbum?: string;
    savedListingId?: string;
    drawer?: string;
  }[]>([]);
  const [batchLoc, setBatchLoc] = useState('');
  const [batchMediaPreset, setBatchMediaPreset] = useState('VG+');
  const [batchSleevePreset, setBatchSleevePreset] = useState('VG+');
  const [cancelBatchFlag, setCancelBatchFlag] = useState(false);
  const cancelBatchRef = useRef(false);
  
  // Input states
  const [discogsUrl, setDiscogsUrl] = useState('');
  const [manualQuery, setManualQuery] = useState('');
  const [drawer, setDrawer] = useState('');

  // Core workspace states
  const [activeListingId, setActiveListingId] = useState<string | null>(null);
  const [drawerSaveNotice, setDrawerSaveNotice] = useState<string | null>(null);
  const [release, setRelease] = useState<DiscogsRelease | null>(null);
  const [condition, setCondition] = useState<ConditionSelection>({
    mediaCondition: 'VG+',
    mediaDetails: 'Mídia em muito bom estado (avaliação visual sob luz forte). Poucos riscos superficiais sutis de manuseio.',
    sleeveCondition: 'VG+',
    sleeveDetails: 'Capa conservada. Leves desgastes naturais nas pontas e bordas devido ao tempo de armazenamento.'
  });
  const [pricing, setPricing] = useState<PricingConfig>({ ...DEFAULT_PRICING });
  const [shopeeListing, setShopeeListing] = useState<ShopeeListing | null>(null);
  const [mercadoLivreListing, setMercadoLivreListing] = useState<MercadoLivreListing | null>(null);
  const [customImages, setCustomImages] = useState<string[]>([]);
  const [isPersonal, setIsPersonal] = useState<boolean>(false);
  const [isGarimpo, setIsGarimpo] = useState<boolean>(false);
  const [garimpoDetails, setGarimpoDetails] = useState<string>('');
  const [isOnlineExclusive, setIsOnlineExclusive] = useState<boolean>(false);
  const [onlineExclusiveDetails, setOnlineExclusiveDetails] = useState<string>('');
  const [isDoubleAlbum, setIsDoubleAlbum] = useState<boolean>(false);
  const [isBoxSet, setIsBoxSet] = useState<boolean>(false);
  const [isSpecialEdition, setIsSpecialEdition] = useState<boolean>(false);
  const [isGatefold, setIsGatefold] = useState<boolean>(false);
  const [specialEditionDetails, setSpecialEditionDetails] = useState<string>('');
  const [activeCover, setActiveCover] = useState<string>('');

  // Status states
  const [loading, setLoading] = useState(false);
  const [isFetchingCover, setIsFetchingCover] = useState(false);
  const [generatingAd, setGeneratingAd] = useState(false);
  const [isSavingListing, setIsSavingListing] = useState(false);
  const [isSavedSuccess, setIsSavedSuccess] = useState(false);
  const [isPublishingMarketplaces, setIsPublishingMarketplaces] = useState(false);
  const [publishMarketplaceSuccess, setPublishMarketplaceSuccess] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<{ message: string; title: string; id: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleFindWorkspaceCover = async () => {
    if (!release || isFetchingCover) return;
    setIsFetchingCover(true);
    setError(null);
    try {
      const res = await findAlbumCoverResilient({
        artist: release.artist,
        title: release.title,
        hintText: release.artist ? `${release.artist} ${release.title}` : release.title
      });
      if (res.success && res.coverImage) {
        setRelease(prev => prev ? { ...prev, coverImage: res.coverImage } : prev);
        setActiveCover(res.coverImage);
        setCoverSource('discogs');
        setSuccessMsg('✓ Capa oficial encontrada e aplicada ao anúncio!');
      } else {
        setError('Não encontramos capa oficial automática para este título. Você pode enviar uma foto real logo abaixo.');
      }
    } catch {
      setError('Erro ao buscar capa online. Tente novamente ou envie uma foto real.');
    } finally {
      setIsFetchingCover(false);
    }
  };

  const handleToggleMaintenanceMode = (enabled: boolean) => {
    setMaintenanceMode(enabled);
    try {
      localStorage.setItem('valdir_maintenance_mode_active', enabled ? 'true' : 'false');
      localStorage.removeItem('valdir_maintenance_mode');
      setDoc(doc(db, 'settings', 'store_config'), { 
        maintenanceMode: enabled, 
        updatedAt: new Date().toISOString() 
      }, { merge: true }).catch(() => {});
    } catch {}
    setSuccessMsg(
      enabled
        ? '✓ Modo Em Construção / WhatsApp ATIVADO para clientes no domínio.'
        : '✓ Modo Em Construção DESATIVADO. Vitrine online aberta ao público!'
    );
  };
  const [isCapturing, setIsCapturing] = useState(false);
  const [exportingImage, setExportingImage] = useState(false);

  // Copy buttons interactive states
  const [copiedTitle, setCopiedTitle] = useState(false);
  const [copiedDesc, setCopiedDesc] = useState(false);
  const [copiedMlTitle, setCopiedMlTitle] = useState(false);
  const [copiedMlDesc, setCopiedMlDesc] = useState(false);

  // Price overlay on generated art
  const [showPriceOnArt, setShowPriceOnArt] = useState(false);
  const [priceOnArtType, setPriceOnArtType] = useState<'shopee' | 'direct'>('shopee');

  // Cover image source selector: 'discogs' or 'real' (product photos)
  const [coverSource, setCoverSource] = useState<'discogs' | 'real'>('discogs');

  // Artist Discogs biography state
  const [artistBio, setArtistBio] = useState<{
    artist: string;
    artistId?: number | string;
    bio: string | null;
    realname?: string | null;
    profileImage?: string | null;
    discogsUrl?: string | null;
    source?: string;
  } | null>(null);
  const [isBioExpanded, setIsBioExpanded] = useState<boolean>(false);

  const [activePlatform, setActivePlatform] = useState<'shopee' | 'mercadolivre'>('shopee');

  // QR Code Modal State
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrModalListing, setQrModalListing] = useState<any | null>(null);
  const [thermalPrintListing, setThermalPrintListing] = useState<SavedListing | null>(null);
  const [instagramModalListing, setInstagramModalListing] = useState<any | null>(null);

  // Saved listings state (loaded from local storage)
  const [savedListings, setSavedListings] = useState<SavedListing[]>([]);

  // Busca biografia do artista apenas quando há artistId válido do Discogs (evita spam durante digitação)
  useEffect(() => {
    setIsBioExpanded(false);
    const artistName = release?.artist?.trim();
    const artistId = (release as any)?.artistId;

    if (!artistName || !artistId || !/^\d+$/.test(String(artistId)) || /various|v[áa]rios|colet[âa]nea/i.test(artistName)) {
      setArtistBio(null);
      return;
    }

    let isMounted = true;
    const timer = setTimeout(() => {
      fetchArtistBioResilient(artistName, artistId, true)
        .then((data) => {
          if (isMounted) {
            if (data && data.success && data.bio && typeof data.bio === 'string' && data.bio.trim() !== '') {
              setArtistBio(data);
            } else {
              setArtistBio(null);
            }
          }
        })
        .catch(() => {
          if (isMounted) {
            setArtistBio(null);
          }
        });
    }, 350);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [release?.id, (release as any)?.artistId]);

  // Load and sync saved listings on mount (from Firestore and LocalStorage fallback)
  useEffect(() => {
    const fetchListings = async () => {
      let localData: SavedListing[] = [];
      try {
        const stored = localStorage.getItem('valdir_shopee_listings');
        if (stored) {
          localData = JSON.parse(stored);
          setSavedListings(localData);
        }
      } catch (e) {
        console.error('Erro ao ler rascunhos locais', e);
      }

      try {
        const q = query(collection(db, 'listings'));
        const querySnapshot = await getDocs(q);
        const fbData: SavedListing[] = [];
        querySnapshot.forEach((docSnap) => {
          fbData.push({ id: docSnap.id, ...docSnap.data() } as SavedListing);
        });

        // Sort by createdAt desc in memory to prevent any index errors
        fbData.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

        // Merge unsynced local drafts in memory immediately (without blocking UI on sequential setDoc loops)
        const pendingLocalSync: SavedListing[] = [];
        if (localData.length > 0) {
          for (const localItem of localData) {
            const exists = fbData.some(fbItem => fbItem.id === localItem.id || (fbItem.release.title === localItem.release.title && fbItem.createdAt === localItem.createdAt));
            if (!exists) {
              fbData.push(localItem);
              pendingLocalSync.push(localItem);
            }
          }
          if (pendingLocalSync.length > 0) {
            fbData.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          }
        }

        // Deduplicate saved listings to prevent React duplicate key warning
        const uniqueListings: SavedListing[] = [];
        const seenIds = new Set<string>();
        for (const item of fbData) {
          if (!seenIds.has(item.id)) {
            seenIds.add(item.id);
            uniqueListings.push(item);
          }
        }

        const needsSeed = uniqueListings.length === 0;
        if (needsSeed) {
          uniqueListings.push(...SEED_LISTINGS);
        } else {
          // Backward compatibility: Auto-enrich any existing listings with format particularities
          for (let i = 0; i < uniqueListings.length; i++) {
            const it = uniqueListings[i];
            const isGenericVa = it.specialEditionDetails && /colet[aâ]nea|v[aá]rios\s+artistas|various\s+artists|\bv\.?a\.?\b/i.test(it.specialEditionDetails);
            const sanitizedDetails = isGenericVa ? undefined : it.specialEditionDetails;

            if (it.isDoubleAlbum === undefined && it.isBoxSet === undefined && it.isGatefold === undefined) {
              const detected = detectReleaseParticularities(it.release);
              if (detected.isDoubleAlbum || detected.isBoxSet || detected.isSpecialEdition || detected.isGatefold) {
                uniqueListings[i] = {
                  ...it,
                  isDoubleAlbum: it.isDoubleAlbum ?? detected.isDoubleAlbum,
                  isBoxSet: it.isBoxSet ?? detected.isBoxSet,
                  isSpecialEdition: it.isSpecialEdition ?? detected.isSpecialEdition,
                  isGatefold: it.isGatefold ?? detected.isGatefold,
                  specialEditionDetails: sanitizedDetails || detected.suggestedDetails || undefined
                };
                continue;
              }
            }

            if (isGenericVa) {
              uniqueListings[i] = {
                ...it,
                specialEditionDetails: undefined
              };
            }
          }
        }

        setSavedListings(uniqueListings);
        persistListingsCacheSafe(uniqueListings);

        // Background non-blocking Firestore sync for any pending local items or initial seed
        if (pendingLocalSync.length > 0 || needsSeed) {
          const itemsToSync = needsSeed ? SEED_LISTINGS : pendingLocalSync;
          void Promise.allSettled(
            itemsToSync.map(it => setDoc(doc(db, 'listings', it.id), JSON.parse(JSON.stringify(it))))
          );
        }
      } catch (err) {
        console.warn('Aviso: Operando em modo cache local para anúncios (Firestore offline/conectando):', err);
        if (localData.length === 0) {
          setSavedListings(SEED_LISTINGS);
          persistListingsCacheSafe(SEED_LISTINGS);
        }
      }
    };

    fetchListings();
  }, []);

  // Load Intranet-only customers when entering Intranet
  useEffect(() => {
    if (appMode !== 'intranet' || !isStaff) return;
    const fetchCustomers = async () => {
      try {
        const q = query(collection(db, 'customers'));
        const querySnapshot = await getDocs(q);
        const fbCustomers: Customer[] = [];
        querySnapshot.forEach((docSnap) => {
          fbCustomers.push({ id: docSnap.id, ...docSnap.data() } as Customer);
        });
        fbCustomers.sort((a, b) => a.name.localeCompare(b.name));
        setCustomers(fbCustomers);
      } catch (err) {
        console.warn('Aviso: Operando em modo cache local para clientes:', err);
      }
    };
    fetchCustomers();
  }, [appMode, isStaff]);

  // Load DJ Playlists (local cache immediate, Firestore when Intranet or Storefront playlists needed)
  useEffect(() => {
    const fetchPlaylists = async () => {
      let localData: DJPlaylist[] = [];
      try {
        const stored = localStorage.getItem('valdir_dj_playlists_v1');
        if (stored) {
          localData = JSON.parse(stored);
          setPlaylists(localData);
        }
      } catch {}

      try {
        const q = query(collection(db, 'playlists'));
        const querySnapshot = await getDocs(q);
        const fbPlaylists: DJPlaylist[] = [];
        querySnapshot.forEach((docSnap) => {
          fbPlaylists.push({ id: docSnap.id, ...docSnap.data() } as DJPlaylist);
        });

        if (fbPlaylists.length > 0) {
          fbPlaylists.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          setPlaylists(fbPlaylists);
          try { localStorage.setItem('valdir_dj_playlists_v1', JSON.stringify(fbPlaylists)); } catch {}
        }
      } catch (err) {
        console.warn('Aviso: Operando em cache local para playlists:', err);
      }
    };

    fetchPlaylists();
  }, []);

  const handleSavePlaylists = async (updated: DJPlaylist[]) => {
    setPlaylists(updated);
    try {
      localStorage.setItem('valdir_dj_playlists_v1', JSON.stringify(updated));
    } catch (e) {
      console.warn('Erro ao salvar playlists no localStorage:', e);
    }

    try {
      for (const pl of updated) {
        const cleaned = JSON.parse(JSON.stringify(pl));
        await setDoc(doc(db, 'playlists', pl.id), cleaned);
      }
    } catch (e) {
      console.warn('Aviso: Playlist salva localmente (sincronização na nuvem pendente):', e);
    }
  };

  // Add / Update Customer
  const handleAddCustomer = async (newCustomer: Customer) => {
    setCustomers(prev => {
      const filtered = prev.filter(c => c.id !== newCustomer.id);
      const updated = [newCustomer, ...filtered];
      updated.sort((a, b) => a.name.localeCompare(b.name));
      return updated;
    });
    setSuccessMsg(`Cliente "${newCustomer.name}" cadastrado/atualizado com sucesso!`);

    try {
      const cleaned = JSON.parse(JSON.stringify(newCustomer));
      await setDoc(doc(db, 'customers', newCustomer.id), cleaned);
    } catch (err) {
      console.warn('Aviso: Cliente salvo no cache local (sincronização na nuvem pendente):', err);
    }
  };

  // Delete Customer
  const handleDeleteCustomer = async (id: string) => {
    setCustomers(prev => prev.filter(c => c.id !== id));
    setSuccessMsg('Cliente removido com sucesso.');

    try {
      await deleteDoc(doc(db, 'customers', id));
    } catch (err) {
      console.warn('Aviso: Cliente excluído localmente (sincronização na nuvem pendente):', err);
    }
  };

  // Load Intranet-only Saved Labels & Sales Orders when entering Intranet
  useEffect(() => {
    if (appMode !== 'intranet' || !isStaff) return;
    const fetchIntranetRecords = async () => {
      try {
        const storedLabels = localStorage.getItem('valdir_saved_labels_v1');
        if (storedLabels) setSavedLabels(JSON.parse(storedLabels));
      } catch {}
      try {
        const storedOrders = localStorage.getItem('valdir_sales_orders_v1');
        if (storedOrders) setSalesOrders(JSON.parse(storedOrders));
      } catch {}

      try {
        const [labelsSnap, ordersSnap] = await Promise.all([
          getDocs(query(collection(db, 'saved_labels'))),
          getDocs(query(collection(db, 'sales_orders')))
        ]);

        const fbLabels: SavedLabel[] = [];
        labelsSnap.forEach((docSnap) => fbLabels.push({ id: docSnap.id, ...docSnap.data() } as SavedLabel));
        if (fbLabels.length > 0) {
          fbLabels.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          setSavedLabels(fbLabels);
          try { localStorage.setItem('valdir_saved_labels_v1', JSON.stringify(fbLabels)); } catch {}
        }

        const fbOrders: PhysicalSaleOrder[] = [];
        ordersSnap.forEach((docSnap) => fbOrders.push({ id: docSnap.id, ...docSnap.data() } as PhysicalSaleOrder));
        if (fbOrders.length > 0) {
          fbOrders.sort((a, b) => new Date(b.soldAt).getTime() - new Date(a.soldAt).getTime());
          setSalesOrders(fbOrders);
          try { localStorage.setItem('valdir_sales_orders_v1', JSON.stringify(fbOrders)); } catch {}
        }
      } catch (err) {
        console.warn('Aviso: Operando em modo cache local para etiquetas e pedidos:', err);
      }
    };

    fetchIntranetRecords();
  }, [appMode, isStaff]);

  // Save Cart to LocalStorage on change
  useEffect(() => {
    try {
      localStorage.setItem('valdir_active_cart_v1', JSON.stringify(cartItems));
    } catch (e) {
      console.error('Erro ao persistir carrinho:', e);
    }
  }, [cartItems]);

  // Save Label Handler (keeps Firestore docs compact by stripping large base64 images)
  const handleSaveLabel = async (newLabel: SavedLabel) => {
    const compactLabel: SavedLabel = { ...newLabel };
    if (compactLabel.labelImageUrl && compactLabel.labelImageUrl.startsWith('data:') && compactLabel.labelImageUrl.length > 2000) {
      delete compactLabel.labelImageUrl;
    }

    setSavedLabels(prev => {
      const filtered = prev.filter(l => l.id !== compactLabel.id && !(l.barcode === compactLabel.barcode && l.format === compactLabel.format));
      const updated = [compactLabel, ...filtered];
      try {
        localStorage.setItem('valdir_saved_labels_v1', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    try {
      const cleaned = JSON.parse(JSON.stringify(compactLabel));
      await setDoc(doc(db, 'saved_labels', compactLabel.id), cleaned);
    } catch (err) {
      console.error('Erro ao salvar etiqueta no Firestore:', err);
    }
  };

  // Delete Label Handler
  const handleDeleteLabel = async (id: string) => {
    setSavedLabels(prev => {
      const updated = prev.filter(l => l.id !== id);
      try {
        localStorage.setItem('valdir_saved_labels_v1', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    try {
      await deleteDoc(doc(db, 'saved_labels', id));
      setSuccessMsg('Etiqueta removida do histórico.');
    } catch (err) {
      console.error('Erro ao excluir etiqueta no Firestore:', err);
    }
  };

  const handleClearAllLabels = () => {
    setSavedLabels([]);
    localStorage.removeItem('valdir_saved_labels_v1');
  };

  // Cart Handlers
  const handleAddToCart = (listing: SavedListing, customPrice?: number) => {
    const originalPrice = customPrice !== undefined ? customPrice : getListingSalePrice(listing);
    const cartItemId = `cart_${listing.id}_${Date.now()}`;
    const newCartItem: CartItem = {
      id: cartItemId,
      listingId: listing.id,
      listing,
      barcode: getCanonicalBarcode(listing),
      artist: listing.release.artist,
      title: listing.release.title,
      coverImage: listing.customImages?.[0] || listing.release.coverImage,
      drawer: listing.drawer,
      originalPrice,
      discount: 0,
      finalPrice: originalPrice,
      mediaCondition: listing.condition?.mediaCondition || 'VG+',
      sleeveCondition: listing.condition?.sleeveCondition || 'VG+',
      addedAt: new Date().toISOString()
    };

    setCartItems(prev => {
      // If already in cart, don't duplicate unique vinyl record
      const exists = prev.some(item => item.listingId === listing.id);
      if (exists) {
        return prev;
      }
      return [newCartItem, ...prev];
    });

    setSuccessMsg(`✓ Adicionado ao Carrinho: ${listing.release.artist} - ${listing.release.title}`);
  };

  const handleRemoveFromCart = (itemId: string) => {
    setCartItems(prev => prev.filter(item => item.id !== itemId));
  };

  const handleUpdateCartDiscount = (itemId: string, discount: number) => {
    setCartItems(prev => prev.map(item => {
      if (item.id === itemId) {
        const safeDisc = Math.max(0, discount);
        return {
          ...item,
          discount: safeDisc,
          finalPrice: Math.max(0, item.originalPrice - safeDisc)
        };
      }
      return item;
    }));
  };

  const handleClearCart = () => {
    setCartItems([]);
    try {
      localStorage.removeItem('valdir_active_cart_v1');
    } catch {}
  };

  // Complete Physical Sale Order
  const handleCompleteSale = async (order: PhysicalSaleOrder) => {
    try {
      // 1. Save order to Firestore 'sales_orders'
      const cleanedOrder = JSON.parse(JSON.stringify(order));
      await setDoc(doc(db, 'sales_orders', order.id), cleanedOrder);

      setSalesOrders(prev => {
        const filtered = prev.filter(o => o.id !== order.id);
        const updated = [order, ...filtered];
        try {
          localStorage.setItem('valdir_sales_orders_v1', JSON.stringify(updated));
        } catch {}
        return updated;
      });

      // 2. Mark all items in listing database as 'sold' and trigger Omnichannel Stock Lock across Marketplaces (Mercado Livre & Shopee)
      const updatedListings = [...savedListings];
      for (const item of order.items) {
        const idx = updatedListings.findIndex(l => l.id === item.listingId || l.barcode === item.barcode);
        if (idx !== -1) {
          const currentItem = updatedListings[idx];
          const updatedListing: SavedListing = {
            ...currentItem,
            status: 'sold',
            customerId: order.customerId,
            customerName: order.customerName,
            saleDetails: {
              salePrice: item.finalPrice,
              platform: order.channel,
              soldAt: order.soldAt,
              netProfit: item.finalPrice,
              paymentStatus: 'pago',
              paymentMethod: order.paymentMethod
            }
          };
          updatedListings[idx] = updatedListing;
          const cleanedListing = JSON.parse(JSON.stringify(updatedListing));
          await setDoc(doc(db, 'listings', updatedListing.id), cleanedListing);

          // 🛡️ Trigger Omnichannel Stock Lock on Backend (Pauses listing on Mercado Livre & Shopee)
          try {
            fetch('/api/marketplaces/sync-sold-item', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                listingId: currentItem.id,
                listing: currentItem,
                soldPlatform: order.channel === 'physical_store' ? 'physical_store' : 'online_store',
                orderId: order.orderNumber,
                salePrice: item.finalPrice,
                buyerName: order.customerName || 'Cliente Balcão',
                buyerCity: 'Santa Maria',
                buyerState: 'RS'
              })
            }).catch(e => console.warn('Aviso sincronização estoque marketplace:', e));
          } catch (e) {
            console.warn('Erro ao disparar trava omnichannel:', e);
          }
        }
      }

      setSavedListings(updatedListings);
      persistListingsCacheSafe(updatedListings);
      setSuccessMsg(`✓ Pedido ${order.orderNumber} finalizado! Total: R$ ${order.totalAmount.toFixed(2)}`);
    } catch (err) {
      console.error('Erro ao finalizar venda:', err);
      throw err;
    }
  };

  // Refund / Cancel Sale Order
  const handleRefundSale = async (orderId: string) => {
    try {
      const ord = salesOrders.find(o => o.id === orderId);
      if (!ord) return;

      // 1. Restore items to 'available' in listings
      const updatedListings = [...savedListings];
      for (const item of ord.items) {
        const idx = updatedListings.findIndex(l => l.id === item.listingId || l.barcode === item.barcode);
        if (idx !== -1) {
          const restored: SavedListing = {
            ...updatedListings[idx],
            status: 'available',
            saleDetails: undefined
          };
          updatedListings[idx] = restored;
          const cleaned = JSON.parse(JSON.stringify(restored));
          await setDoc(doc(db, 'listings', restored.id), cleaned);
        }
      }
      setSavedListings(updatedListings);
      persistListingsCacheSafe(updatedListings);

      // 2. Delete from sales_orders
      await deleteDoc(doc(db, 'sales_orders', orderId));
      setSalesOrders(prev => {
        const updated = prev.filter(o => o.id !== orderId);
        try {
          localStorage.setItem('valdir_sales_orders_v1', JSON.stringify(updated));
        } catch {}
        return updated;
      });

      setSuccessMsg(`✓ Pedido ${ord.orderNumber} estornado com sucesso. Discos retornaram ao estoque!`);
    } catch (err) {
      console.error('Erro ao estornar venda:', err);
      setError('Erro ao estornar venda no banco de dados.');
    }
  };

  // Sync pricing if release lowest price changes for manual items (do not force foreign Discogs USD onto store price)
  useEffect(() => {
    if (activeListingId) return; // Do not overwrite price of loaded listing

    if (release && release.isManual && release.lowestPriceUsd) {
      setPricing((prev) => {
        const priceVal = release.lowestPriceUsd || prev.directPrice || prev.basePriceBrl;
        return {
          ...prev,
          basePriceBrl: priceVal,
          useExchange: false,
          directPrice: priceVal,
          mode: 'direct'
        };
      });
    }
  }, [release, activeListingId]);

  // Clean success/error alerts automatically
  useEffect(() => {
    if (successMsg) {
      const t = setTimeout(() => setSuccessMsg(null), 4000);
      return () => clearTimeout(t);
    }
  }, [successMsg]);

  // Helper formula to compute listed Shopee price (replicated from PricingCalculator for sync)
  const calculateShopeePrice = (p: PricingConfig) => {
    if ((p.mode || 'direct') === 'direct') {
      return p.directPrice ?? p.basePriceBrl;
    }
    const baseInBrl = p.useExchange ? p.basePriceBrl * p.exchangeRate : p.basePriceBrl;
    const costWithPackaging = baseInBrl + p.packagingCost;
    const targetNetPayout = costWithPackaging * (1 + p.profitMarginPercent / 100);
    const commissionRate = p.shopeeCommissionPercent / 100;
    const divisor = 1 - commissionRate;
    return divisor > 0 ? (targetNetPayout + p.shopeeFixedFee) / divisor : 0;
  };

  // Export metadata card as image (screenshot)
  const handleExportImage = async () => {
    if (!release) return;
    
    setExportingImage(true);
    setIsCapturing(true);
    
    // Give state/DOM a brief moment to update and render fully expanded tracklist
    await new Promise((resolve) => setTimeout(resolve, 350));
    
    try {
      const node = document.getElementById('album-metadata-card');
      if (!node) {
        throw new Error('Card do álbum não encontrado.');
      }
      
      const { toPng } = await import('html-to-image');
      const dataUrl = await toPng(node, {
        cacheBust: true,
        style: {
          transform: 'scale(1)',
          borderRadius: '16px',
          boxShadow: 'none',
        },
        backgroundColor: '#ffffff',
        pixelRatio: 2.5, // Super crisp high resolution image!
      });
      
      // Download trigger
      const link = document.createElement('a');
      const safeTitle = String(release.title || 'disco').replace(/[^a-z0-9]/gi, '_').toLowerCase();
      link.download = `valdir_discos_${safeTitle}.png`;
      link.href = dataUrl;
      link.click();
      
      setSuccessMsg('Foto do álbum gerada com sucesso!');
    } catch (err: any) {
      console.error('Erro ao gerar imagem:', err);
      setError('Não foi possível gerar a imagem do álbum. Tente novamente.');
    } finally {
      setIsCapturing(false);
      setExportingImage(false);
    }
  };

  // Extract metadata
  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setActiveListingId(null);
    setIsSavedSuccess(false);
    setRelease(null);
    setShopeeListing(null);
    setMercadoLivreListing(null);
    setCustomImages([]);
    setActiveCover('');

    const payload: { url?: string; query?: string } = {};
    if (activeTab === 'url') {
      if (!discogsUrl.trim()) {
        setError('Por favor, cole um link válido do Discogs.');
        return;
      }
      payload.url = discogsUrl.trim();
    } else {
      if (!manualQuery.trim()) {
        setError('Por favor, digite o nome do Artista e do Álbum.');
        return;
      }
      payload.query = manualQuery.trim();
    }

    setLoading(true);

    try {
      const data = await extractDiscogsResilient(payload);
      if (!data.success || !data.release) {
        throw new Error(data.error || 'Não foi possível extrair as informações do disco.');
      }

      const normalizedRelease = normalizeReleasePayload(data.release);
      setRelease(normalizedRelease);
      setCustomImages([]);
      setIsPersonal(false);
      setActiveCover(normalizedRelease.coverImage || '');
      setCoverSource('discogs');

      // Auto-detect album particularities (Álbum Duplo, Box Set, Capa Dupla Gatefold, Edição Especial)
      try {
        const detectedPart = detectReleaseParticularities(normalizedRelease);
        setIsDoubleAlbum(detectedPart.isDoubleAlbum);
        setIsBoxSet(detectedPart.isBoxSet);
        setIsGatefold(detectedPart.isGatefold);
        setIsSpecialEdition(detectedPart.isSpecialEdition);
        if (detectedPart.suggestedDetails) {
          setSpecialEditionDetails(detectedPart.suggestedDetails);
        }
      } catch (partErr) {
        console.warn('Particularity detection skipped:', partErr);
      }

      // Immediately unblock the extraction UI and show instant local ads
      const userPrice = (pricing.mode === 'direct' || !pricing.mode)
        ? (pricing.directPrice !== undefined && pricing.directPrice !== null && pricing.directPrice > 0 ? pricing.directPrice : pricing.basePriceBrl)
        : calculateShopeePrice(pricing);
      try {
        const instantAds = buildLocalMarketplaceAds({
          release: normalizedRelease,
          condition,
          pricing: { ...pricing, basePriceBrl: userPrice, directPrice: userPrice },
          drawer
        });
        setShopeeListing(instantAds.shopee);
        setMercadoLivreListing(instantAds.mercadolivre);
      } catch (adErr) {
        console.warn('Instant local ad generation fallback:', adErr);
        const safeFallbackTitle = `${normalizedRelease.artist} - ${normalizedRelease.title}`.slice(0, 60);
        setShopeeListing({
          title: `LP ${normalizedRelease.artist} - ${normalizedRelease.title}`.slice(0, 115),
          description: `${normalizedRelease.artist} - ${normalizedRelease.title}`,
          suggestedPrice: userPrice || 0,
          hashtags: ['#valdirdiscos', '#vinil']
        });
        setMercadoLivreListing({
          title: `LP ${safeFallbackTitle}`.slice(0, 60),
          description: `${normalizedRelease.artist} - ${normalizedRelease.title}`,
          suggestedPrice: userPrice || 0
        });
      }
      setLoading(false);
      setSuccessMsg('Metadados extraídos rapidamente! Anúncios prontos para revisar e salvar.');
    } catch (err: any) {
      setError(err?.message || 'Ocorreu um erro ao extrair os dados do disco.');
      setLoading(false);
    }
  };

  // Trigger manual re-generation of all ads
  const handleGenerateAd = async () => {
    if (!release) return;
    setError(null);
    setGeneratingAd(true);

    try {
      const userPrice = (pricing.mode === 'direct' || !pricing.mode)
        ? (pricing.directPrice !== undefined && pricing.directPrice !== null && pricing.directPrice > 0 ? pricing.directPrice : pricing.basePriceBrl)
        : calculateShopeePrice(pricing);

      const data = await generateAllAdsResilient({
        release,
        condition,
        pricing: { ...pricing, basePriceBrl: userPrice, directPrice: userPrice },
        drawer,
        isGarimpo,
        garimpoDetails: isGarimpo ? garimpoDetails : undefined
      });

      setShopeeListing(data.shopee);
      setMercadoLivreListing(data.mercadolivre);
      setSuccessMsg('Anúncios Shopee e Mercado Livre atualizados com sucesso!');
    } catch (err: any) {
      setError(`Erro ao gerar anúncios: ${err.message}`);
    } finally {
      setGeneratingAd(false);
    }
  };

  // Real-time synchronization of location (drawer) with ad titles and descriptions without redundant 'Loc:'
  const handleDrawerChange = (newVal: string) => {
    setDrawer(newVal);
    const cleanDrawer = cleanLocationCode(newVal);
    const currentImportTag = getImportTag(release?.country);

    // 1. Sync Mercado Livre title in real-time
    setMercadoLivreListing(prevMl => {
      if (!prevMl) return prevMl;
      const current = prevMl.title || '';
      const updatedTitle = buildOptimizedTitle({
        artist: release?.artist || '',
        title: release?.title || '',
        drawer: cleanDrawer,
        platform: 'mercadolivre',
        customBase: current || undefined,
        isOnlySleeve: condition.mediaCondition === 'SEM_DISCO',
        isOnlyMedia: condition.sleeveCondition === 'SEM_CAPA',
        importTag: currentImportTag
      });
      return {
        ...prevMl,
        title: updatedTitle
      };
    });

    // 2. Sync Shopee title in real-time
    setShopeeListing(prevSh => {
      if (!prevSh) return prevSh;
      const current = prevSh.title || '';
      const updatedTitle = buildOptimizedTitle({
        artist: release?.artist || '',
        title: release?.title || '',
        drawer: cleanDrawer,
        platform: 'shopee',
        customBase: current || undefined,
        isOnlySleeve: condition.mediaCondition === 'SEM_DISCO',
        isOnlyMedia: condition.sleeveCondition === 'SEM_CAPA',
        isMint: condition.mediaCondition === 'M',
        importTag: currentImportTag
      });
      return {
        ...prevSh,
        title: updatedTitle
      };
    });
  };

  // Real-time synchronization when user edits Country of Origin / Pressing
  const handleCountryChange = (newCountry: string) => {
    if (!release) return;
    setRelease({ ...release, country: newCountry });
    const cleanDrawer = cleanLocationCode(drawer);
    const nextImportTag = getImportTag(newCountry);

    setMercadoLivreListing(prevMl => {
      if (!prevMl) return prevMl;
      return {
        ...prevMl,
        title: buildOptimizedTitle({
          artist: release.artist || '',
          title: release.title || '',
          drawer: cleanDrawer,
          platform: 'mercadolivre',
          customBase: prevMl.title || undefined,
          isOnlySleeve: condition.mediaCondition === 'SEM_DISCO',
          isOnlyMedia: condition.sleeveCondition === 'SEM_CAPA',
          importTag: nextImportTag
        })
      };
    });

    setShopeeListing(prevSh => {
      if (!prevSh) return prevSh;
      return {
        ...prevSh,
        title: buildOptimizedTitle({
          artist: release.artist || '',
          title: release.title || '',
          drawer: cleanDrawer,
          platform: 'shopee',
          customBase: prevSh.title || undefined,
          isOnlySleeve: condition.mediaCondition === 'SEM_DISCO',
          isOnlyMedia: condition.sleeveCondition === 'SEM_CAPA',
          isMint: condition.mediaCondition === 'M',
          importTag: nextImportTag
        })
      };
    });
  };

  // Robust clipboard copying function (handles iframe security)
  const copyToClipboard = (text: string, setCopied: (v: boolean) => void) => {
    try {
      // Standard method
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        return;
      }
    } catch (e) {
      console.warn('Clipboard writeText failed, attempting fallback...', e);
    }

    // Fallback selection copying
    const textArea = document.createElement('textarea');
    textArea.value = text;
    // Avoid scrolling to bottom
    textArea.style.top = '0';
    textArea.style.left = '0';
    textArea.style.position = 'fixed';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();

    try {
      const successful = document.execCommand('copy');
      if (successful) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } else {
        setError('Não foi possível copiar automaticamente. Selecione e copie manualmente.');
      }
    } catch (err) {
      setError('Erro ao tentar copiar texto.');
    }
    document.body.removeChild(textArea);
  };

  // Cancel current batch processing
  const handleCancelBatch = () => {
    cancelBatchRef.current = true;
    setCancelBatchFlag(true);
    setSuccessMsg('Solicitação de cancelamento enviada. Aguardando conclusão da linha atual...');
  };

  // Run sequential batch extraction and storage
  const handleProcessBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchText.trim()) {
      setError('Por favor, insira pelo menos um link ou nome de disco na área de texto.');
      return;
    }

    const lines = batchText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) {
      setError('Nenhum link ou nome de disco válido encontrado.');
      return;
    }

    setError(null);
    cancelBatchRef.current = false;
    setCancelBatchFlag(false);
    setIsProcessingBatch(true);

    const initialItems = lines.map((line, idx) => ({
      id: 'batch_' + Date.now() + '_' + idx,
      input: line,
      status: 'pending' as const,
      drawer: batchLoc || undefined
    }));

    setBatchItems(initialItems);

    const getPresetDetails = (media: string, sleeve: string) => {
      const mediaDetailsMap: Record<string, string> = {
        'NM': 'Mídia em estado de nova, brilhante, sem sinais perceptíveis sob luz forte.',
        'VG+': 'Mídia em muito bom estado (avaliação visual sob luz forte). Poucos riscos superficiais sutis de manuseio.',
        'VG': 'Mídia bem conservada (avaliação visual sob luz forte), com marcas leves de manuseio compatíveis com o tempo.',
        'G+': 'Mídia com marcas e riscos visíveis sob luz forte de manuseio contínuo.'
      };
      const sleeveDetailsMap: Record<string, string> = {
        'NM': 'Capa praticamente nova, muito bem preservada, sem marcas evidentes ou desgaste de prateleira.',
        'VG+': 'Capa conservada. Leves desgastes naturais nas pontas e bordas devido ao tempo de armazenamento.',
        'VG': 'Capa com sinais de manuseio moderados, marcas de ringwear (aro do disco) ou pequenas avarias nas bordas.',
        'G+': 'Capa com desgaste acentuado, possivelmente com assinaturas, rasgos parciais ou fita adesiva de reforço.'
      };
      return {
        mediaCondition: media,
        mediaDetails: mediaDetailsMap[media] || 'Mídia avaliada exclusivamente de forma visual sob luz forte no padrão Goldmine.',
        sleeveCondition: sleeve,
        sleeveDetails: sleeveDetailsMap[sleeve] || 'Capa íntegra com sinais normais do tempo.',
        hasInsert: false
      };
    };

    const conditionPreset = getPresetDetails(batchMediaPreset, batchSleevePreset);

    // Copy list to prevent closure captures
    let currentSavedListings = [...savedListings];

    for (let i = 0; i < initialItems.length; i++) {
      // Check for cancellation flag in each iteration
      if (cancelBatchRef.current) {
        setSuccessMsg('Processamento em lote cancelado!');
        break;
      }

      const currentItem = initialItems[i];
      
      // Update state to 'processing' for this item
      setBatchItems(prev =>
        prev.map(item => item.id === currentItem.id ? { ...item, status: 'processing' } : item)
      );

      try {
        const payload: { url?: string; query?: string } = {};
        const isUrl = currentItem.input.startsWith('http') || currentItem.input.includes('discogs.com');
        const isDirectId = /^\d+$/.test(currentItem.input);
        
        if (isUrl || isDirectId) {
          payload.url = currentItem.input;
        } else {
          payload.query = currentItem.input;
        }

        // 1. Extract Details
        const extractData = await extractDiscogsResilient(payload);
        if (!extractData.success || !extractData.release) {
          throw new Error(extractData.error || 'Não foi possível extrair metadados.');
        }

        const extractedRelease: DiscogsRelease = normalizeReleasePayload(extractData.release);

        // 2. Generate Ads locally in 0ms (reliable, zero rate-limit delay)
        const shopeePrice = calculateShopeePrice(pricing);
        const genData = buildLocalMarketplaceAds({
          release: extractedRelease,
          condition: conditionPreset,
          pricing: { ...pricing, basePriceBrl: shopeePrice },
          drawer: batchLoc
        });

        // 3. Save to database
        const newListId = 'list_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
        const newListing: SavedListing = {
          id: newListId,
          release: extractedRelease,
          condition: conditionPreset,
          pricing: pricing,
          shopee: genData.shopee,
          mercadolivre: genData.mercadolivre || undefined,
          createdAt: new Date().toISOString(),
          drawer: batchLoc || undefined,
          status: 'available'
        };

        // Save to Firestore Database
        const cleanedListing = stripUndefined(newListing);
        await setDoc(doc(db, 'listings', newListId), cleanedListing);

        // Update local state incrementally
        currentSavedListings = [cleanedListing, ...currentSavedListings];
        setSavedListings(currentSavedListings);
        persistListingsCacheSafe(currentSavedListings);

        // Mark as completed
        setBatchItems(prev =>
          prev.map(item =>
            item.id === currentItem.id
              ? {
                  ...item,
                  status: 'completed',
                  artistAlbum: `${extractedRelease.artist} - ${extractedRelease.title}`,
                  savedListingId: newListId
                }
              : item
          )
        );

      } catch (err: any) {
        console.error('Erro ao processar item do lote:', err);
        setBatchItems(prev =>
          prev.map(item =>
            item.id === currentItem.id
              ? { ...item, status: 'error', error: err.message || 'Erro desconhecido' }
              : item
          )
        );
      }

      // Brief delay to respect Discogs API rate limits
      await new Promise(resolve => setTimeout(resolve, 750));
    }

    setIsProcessingBatch(false);
    cancelBatchRef.current = false;
    setCancelBatchFlag(false);
  };

  // Save listing to Firestore and LocalStorage
  const handleSaveListing = async () => {
    if (!release) return;

    setIsSavingListing(true);
    setIsSavedSuccess(false);
    setError(null);

    const userStorePrice = (pricing.mode === 'direct' || !pricing.mode)
      ? (pricing.directPrice !== undefined && pricing.directPrice !== null && pricing.directPrice > 0 ? pricing.directPrice : pricing.basePriceBrl)
      : calculateShopeePrice(pricing);

    const finalPricing: PricingConfig = {
      ...pricing,
      basePriceBrl: userStorePrice,
      directPrice: userStorePrice,
      mode: pricing.mode || 'direct'
    };

    const generatedFallback = buildLocalMarketplaceAds({
      release,
      condition,
      pricing: finalPricing,
      drawer,
      isGarimpo,
      garimpoDetails: isGarimpo ? garimpoDetails : undefined
    });

    const finalShopee = shopeeListing
      ? { ...shopeeListing, suggestedPrice: userStorePrice }
      : generatedFallback.shopee;

    const finalMl = mercadoLivreListing
      ? { ...mercadoLivreListing, suggestedPrice: userStorePrice }
      : generatedFallback.mercadolivre;

    if (!shopeeListing) setShopeeListing(finalShopee);
    if (!mercadoLivreListing) setMercadoLivreListing(finalMl);

    const existingListing = activeListingId
      ? savedListings.find(l => l.id === activeListingId)
      : undefined;

    const id = existingListing ? existingListing.id : ('list_' + Date.now());
    setActiveListingId(id);

    const barcode = existingListing?.barcode || `VD-${String(id || '').replace('list_', '').slice(-8)}`;

    // Ensure embedded base64 images don't exceed Firestore's 1MB document limit
    let safeCustomImages = [...customImages];
    let safeRelease = { ...release };
    if (safeCustomImages.length > 0 && JSON.stringify(safeCustomImages).length > 550_000) {
      const recompressed: string[] = [];
      for (const imgStr of safeCustomImages.slice(0, 4)) {
        if (imgStr.startsWith('data:')) {
          try {
            recompressed.push(await compressImage(imgStr, 620, 620, 0.58));
          } catch {
            recompressed.push(imgStr);
          }
        } else {
          recompressed.push(imgStr);
        }
      }
      safeCustomImages = recompressed;
      setCustomImages(safeCustomImages);
    }
    if (safeRelease.coverImage?.startsWith('data:') && safeRelease.coverImage.length > 300_000) {
      try {
        safeRelease.coverImage = await compressImage(safeRelease.coverImage, 620, 620, 0.58);
      } catch {}
    }

    const newListing: SavedListing = stripUndefined({
      id,
      release: safeRelease,
      condition,
      pricing: finalPricing,
      shopee: finalShopee,
      mercadolivre: finalMl || undefined,
      createdAt: existingListing ? existingListing.createdAt : new Date().toISOString(),
      drawer: drawer || undefined,
      customImages: safeCustomImages.length > 0 ? safeCustomImages : undefined,
      status: isPersonal ? 'personal' : 'available',
      barcode,
      salesChannels: activeSalesChannels.length > 0 ? activeSalesChannels : ['physical_store', 'online_store', 'shopee', 'mercadolivre'],
      isGarimpo: isGarimpo || undefined,
      garimpoDetails: isGarimpo && garimpoDetails.trim() ? garimpoDetails.trim() : undefined,
      isOnlineExclusive: isOnlineExclusive || undefined,
      onlineExclusiveDetails: isOnlineExclusive && onlineExclusiveDetails.trim() ? onlineExclusiveDetails.trim() : undefined,
      isDoubleAlbum: isDoubleAlbum || undefined,
      isBoxSet: isBoxSet || undefined,
      isSpecialEdition: isSpecialEdition || undefined,
      isGatefold: isGatefold || undefined,
      specialEditionDetails: specialEditionDetails.trim() ? specialEditionDetails.trim() : undefined
    });

    const updated = savedListings.some(l => l.id === id)
      ? savedListings.map(l => l.id === id ? newListing : l)
      : [newListing, ...savedListings];

    setSavedListings(updated);
    persistListingsCacheSafe(updated);

    let cloudSynced = false;
    try {
      const cleanedListing = stripUndefined(newListing);
      await setDoc(doc(db, 'listings', id), cleanedListing);
      cloudSynced = true;
    } catch (err: any) {
      console.error('Erro ao salvar no Firestore:', err);
      setError(`Salvo localmente, mas erro ao sincronizar na nuvem: ${err?.message || 'verifique o tamanho das fotos ou a conexão.'}`);
    } finally {
      setIsSavingListing(false);
      setIsSavedSuccess(true);
      const toastData = {
        message: cloudSynced
          ? (existingListing ? 'Anúncio Atualizado!' : 'Anúncio Salvo Online!')
          : 'Salvo Localmente (Pendente Nuvem)',
        title: `${release.artist} - ${release.title}`,
        id
      };
      setSaveToast(toastData);
      if (cloudSynced) {
        setSuccessMsg(`✓ ${toastData.message}`);
      }

      setTimeout(() => {
        setIsSavedSuccess(false);
      }, 4000);
    }
  };

  // Publish active workspace listing directly to Mercado Livre and Shopee
  const handlePublishCurrentListingToMarketplaces = async (targetPlatforms: ('mercadolivre' | 'shopee')[]) => {
    if (!release) return;
    setIsPublishingMarketplaces(true);
    setPublishMarketplaceSuccess(null);

    const id = activeListingId || `valdir-${Date.now()}`;
    const channelsToAdd = targetPlatforms;
    const combinedChannels = Array.from(new Set([...activeSalesChannels, ...channelsToAdd])) as SalesChannel[];
    setActiveSalesChannels(combinedChannels);

    const currentItemToPublish: SavedListing = {
      id,
      release,
      condition,
      pricing,
      shopee: shopeeListing || { title: `${release.artist} - ${release.title}`, description: '', category: '', tags: [] },
      mercadolivre: mercadoLivreListing || { title: `${release.artist} - ${release.title}`.slice(0, 60), description: '', category: 'Música e Vinil' },
      drawer,
      customImages,
      isGarimpo,
      garimpoDetails,
      isOnlineExclusive,
      onlineExclusiveDetails,
      isDoubleAlbum,
      isBoxSet,
      isSpecialEdition,
      isGatefold,
      specialEditionDetails,
      salesChannels: combinedChannels,
      status: isPersonal ? 'personal' : 'available',
      createdAt: new Date().toISOString(),
      quantity: 1
    };

    try {
      const res = await fetch('/api/marketplaces/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listing: currentItemToPublish,
          targetPlatforms
        })
      });
      const data = await res.json();
      if (data.success && data.publications) {
        currentItemToPublish.marketplacePublications = {
          ...(currentItemToPublish.marketplacePublications || {}),
          ...data.publications
        };

        await handleUpdateListing(currentItemToPublish);
        setActiveListingId(id);

        const platformNames = targetPlatforms.map(p => p === 'mercadolivre' ? 'Mercado Livre' : 'Shopee').join(' e ');
        setPublishMarketplaceSuccess(`✓ Publicado com sucesso no ${platformNames}!`);
        setSuccessMsg(`✓ Anúncio publicado e ativo no ${platformNames}!`);
        setTimeout(() => setPublishMarketplaceSuccess(null), 5000);
      }
    } catch (err) {
      console.error('Erro ao publicar nos marketplaces:', err);
      setError('Erro ao enviar anúncio para as APIs dos Marketplaces.');
    } finally {
      setIsPublishingMarketplaces(false);
    }
  };

  // Delete listing from Firestore and LocalStorage
  const handleDeleteListing = async (id: string) => {
    const updated = savedListings.filter((l) => l.id !== id);
    setSavedListings(updated);
    persistListingsCacheSafe(updated);
    setSuccessMsg('Excluindo do histórico...');

    try {
      await deleteDoc(doc(db, 'listings', id));
      setSuccessMsg('Anúncio excluído com sucesso do histórico e da nuvem.');
    } catch (err) {
      console.error('Erro ao excluir no Firestore:', err);
      setError('Excluído localmente, mas erro ao sincronizar com a nuvem.');
    }
  };

  // Update or insert a listing in local state & Firestore (used for store management and new Lotes)
  const handleUpdateListing = async (updatedListing: SavedListing) => {
    const cleanListing = stripUndefined(updatedListing);
    const exists = savedListings.some((l) => l.id === cleanListing.id);
    const updated = exists
      ? savedListings.map((l) => l.id === cleanListing.id ? cleanListing : l)
      : [cleanListing, ...savedListings];
    setSavedListings(updated);
    persistListingsCacheSafe(updated);

    setSaveToast({
      message: exists ? 'Alterações Salvas!' : 'Item Cadastrado!',
      title: `${cleanListing.release.artist} - ${cleanListing.release.title}`,
      id: cleanListing.id
    });

    try {
      await setDoc(doc(db, 'listings', cleanListing.id), cleanListing);
    } catch (err) {
      console.error('Erro ao atualizar no Firestore:', err);
      setError('Atualizado localmente, mas erro ao sincronizar com a nuvem.');
    }
  };

  // Reload saved listing into active workspace
  const handleSelectListing = (item: SavedListing) => {
    setActiveListingId(item.id);
    setRelease(item.release);
    setCondition(item.condition);
    setPricing(item.pricing);
    setShopeeListing(item.shopee);
    setMercadoLivreListing(item.mercadolivre || null);
    setDrawer(item.drawer || '');
    const imgs = item.customImages || [];
    setCustomImages(imgs);
    setIsPersonal(item.status === 'personal');
    setIsGarimpo(Boolean(item.isGarimpo));
    setGarimpoDetails(item.garimpoDetails || '');
    setIsOnlineExclusive(Boolean(item.isOnlineExclusive));
    setOnlineExclusiveDetails(item.onlineExclusiveDetails || '');
    setIsDoubleAlbum(Boolean(item.isDoubleAlbum));
    setIsBoxSet(Boolean(item.isBoxSet));
    setIsSpecialEdition(Boolean(item.isSpecialEdition));
    setIsGatefold(Boolean(item.isGatefold));
    setSpecialEditionDetails(item.specialEditionDetails || '');
    setActiveSalesChannels(item.salesChannels || ['physical_store', 'online_store', 'shopee', 'mercadolivre']);
    setActiveCover(imgs.length > 0 ? imgs[0] : (item.release.coverImage || ''));
    setCoverSource(imgs.length > 0 ? 'real' : 'discogs');
    setSuccessMsg(`Carregado: ${item.release.title}`);
  };

  // Helper to resolve icon based on format string
  const getFormatIcon = (formatName: string) => {
    const lower = (formatName || '').toLowerCase();
    if (lower.includes('vinyl') || lower.includes('vinil') || lower.includes('lp')) {
      return <Disc className="h-5 w-5 text-indigo-600" />;
    }
    if (lower.includes('cd')) {
      return <Music className="h-5 w-5 text-indigo-500" />;
    }
    if (lower.includes('dvd')) {
      return <Video className="h-5 w-5 text-rose-500" />;
    }
    return <FileAudio className="h-5 w-5 text-slate-400" />;
  };

  // Clear current active workspace
  const handleResetWorkspace = () => {
    setActiveListingId(null);
    setRelease(null);
    setShopeeListing(null);
    setMercadoLivreListing(null);
    setCustomImages([]);
    setIsPersonal(false);
    setIsGarimpo(false);
    setGarimpoDetails('');
    setIsOnlineExclusive(false);
    setOnlineExclusiveDetails('');
    setIsDoubleAlbum(false);
    setIsBoxSet(false);
    setIsSpecialEdition(false);
    setIsGatefold(false);
    setSpecialEditionDetails('');
    setActiveCover('');
    setDiscogsUrl('');
    setManualQuery('');
    setError(null);
  };

  // Helper to start extracting a new disc after saving or finishing current work
  const handleStartNewExtraction = () => {
    handleResetWorkspace();
    setDrawer('');
    setIsSavedSuccess(false);
    setSaveToast(null);
    setSuccessMsg('Workspace pronto para cadastrar um novo disco!');
    setMainTab('announce');

    // Smoothly scroll to extraction section and focus the input field
    setTimeout(() => {
      const section = document.getElementById('input-extraction-section');
      if (section) {
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      const input = (document.getElementById('discogs-url-input') || document.getElementById('discogs-manual-input')) as HTMLInputElement | null;
      if (input) {
        input.focus();
      }
    }, 100);
  };

  // Helper to compress images client-side using HTML5 Canvas to 800px max and JPEG 70% quality
  const compressImage = (base64Str: string, maxWidth = 800, maxHeight = 800, quality = 0.7): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new window.Image();
      img.src = base64Str;
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível inicializar o compressor de imagem.'));
          return;
        }

        // Draw image on white background (since we export to jpeg which doesn't support alpha)
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        
        const compressedBase64 = canvas.toDataURL('image/jpeg', quality);
        resolve(compressedBase64);
      };
      img.onerror = () => {
        reject(new Error('Erro ao processar imagem para compressão.'));
      };
    });
  };

  // Upload custom/real product images and convert to Base64
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    setError(null);
    const maxFiles = 8;
    if (customImages.length + files.length > maxFiles) {
      setError(`Você pode enviar no máximo ${maxFiles} fotos reais por produto.`);
      return;
    }

    const loaders = (Array.from(files) as File[]).map((file) => {
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            // Compress the image before resolving
            compressImage(reader.result)
              .then((compressed) => resolve(compressed))
              .catch((err) => reject(err));
          } else {
            reject(new Error('Erro ao ler arquivo de imagem.'));
          }
        };
        reader.onerror = () => reject(new Error('Erro na leitura do arquivo.'));
        reader.readAsDataURL(file);
      });
    });

    Promise.all(loaders)
      .then((newImages) => {
        const updated = [...customImages, ...newImages];
        setCustomImages(updated);
        // If there was no active cover or it was the default cover, auto-set to first real photo
        if (newImages.length > 0 && (!activeCover || !activeCover.startsWith('data:'))) {
          setActiveCover(newImages[0]);
        }
        setCoverSource('real');
        setSuccessMsg(`${newImages.length} foto(s) real(is) carregada(s) com sucesso!`);
      })
      .catch((err: any) => {
        setError(err.message || 'Erro ao carregar as fotos.');
      });
  };

  // Remove a custom image
  const handleRemoveImage = (indexToRemove: number) => {
    const removedImg = customImages[indexToRemove];
    const updated = customImages.filter((_, idx) => idx !== indexToRemove);
    setCustomImages(updated);
    
    // If we removed the active cover, fallback to the next available or the Discogs cover
    if (activeCover === removedImg) {
      if (updated.length > 0) {
        setActiveCover(updated[0]);
      } else {
        setActiveCover(release?.coverImage || '');
        setCoverSource('discogs');
      }
    } else if (updated.length === 0) {
      setCoverSource('discogs');
    }
    setSuccessMsg('Foto removida.');
  };

  const displayCover = (coverSource === 'real' && activeCover && activeCover !== release?.coverImage)
    ? activeCover
    : (release?.coverImage || '');

  if (appMode === 'storefront' || !isStaff) {
    if (maintenanceMode && !previewStorefrontOverride) {
      return (
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-slate-50"><Loader2 className="h-7 w-7 animate-spin text-amber-600" /></div>}>
          <UnderConstructionPage
            onOpenIntranet={(targetTab = 'announce') => {
              setMainTab(targetTab);
              if (isStaff) {
                setAppMode('intranet');
              } else {
                setIsIntranetAuthModalOpen(true);
              }
            }}
            onPreviewStorefront={() => setPreviewStorefrontOverride(true)}
            whatsappNumber="5555981164666"
            storeName="Valdir Discos"
          />

          <IntranetAuthModal
            isOpen={isIntranetAuthModalOpen}
            onClose={() => setIsIntranetAuthModalOpen(false)}
            onSuccess={() => {
              setIsIntranetAuthModalOpen(false);
              setAppMode('intranet');
              setMainTab('announce');
            }}
          />
        </Suspense>
      );
    }

    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-white"><Loader2 className="h-7 w-7 animate-spin text-amber-600" /></div>}>
        {previewStorefrontOverride && (
          <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-black flex flex-wrap items-center justify-between sticky top-0 z-50 shadow-md gap-2">
            <span className="flex items-center gap-1.5">
              <span>👁️</span> 
              <span>Modo de Pré-visualização da Vitrine (Seus clientes continuam vendo a página de Atendimento WhatsApp)</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewStorefrontOverride(false)}
                className="px-3 py-1 bg-slate-950 text-white rounded-lg text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Voltar para Página WhatsApp
              </button>
              <button
                type="button"
                onClick={() => {
                  setAppMode('intranet');
                  setMainTab('announce');
                }}
                className="px-3 py-1 bg-white text-slate-950 rounded-lg text-xs font-black hover:bg-slate-100 transition-colors cursor-pointer shadow-sm"
              >
                Ir para Cadastro de Discos &rarr;
              </button>
            </div>
          </div>
        )}
        <PublicStorefront
          listings={savedListings}
          playlists={playlists}
          digitalAlbums={digitalAlbums}
          onOpenIntranet={() => {
            if (isStaff) {
              setAppMode('intranet');
            } else {
              setIsIntranetAuthModalOpen(true);
            }
          }}
          currentUserRole={userRole}
        />

        <IntranetAuthModal
          isOpen={isIntranetAuthModalOpen}
          onClose={() => {
            setIsIntranetAuthModalOpen(false);
            if (!isStaff) {
              setAppMode('storefront');
            }
          }}
          onSuccess={() => {
            setIsIntranetAuthModalOpen(false);
            setAppMode('intranet');
            setMainTab('announce');
          }}
        />

        {isLogoUploadModalOpen && (
          <LogoUploadModal
            isOpen={isLogoUploadModalOpen}
            onClose={() => setIsLogoUploadModalOpen(false)}
          />
        )}
        {qrModalOpen && (
          <DiscQRCodeModal
            isOpen={qrModalOpen}
            onClose={() => setQrModalOpen(false)}
            listing={qrModalListing}
            onSaveLabel={handleSaveLabel}
          />
        )}
        {!!thermalPrintListing && (
          <ThermalPrintModal
            isOpen={!!thermalPrintListing}
            onClose={() => setThermalPrintListing(null)}
            listing={thermalPrintListing}
            onSaveLabel={handleSaveLabel}
          />
        )}
        {!!instagramModalListing && (
          <InstagramAdModal
            isOpen={!!instagramModalListing}
            onClose={() => setInstagramModalListing(null)}
            listing={instagramModalListing}
          />
        )}
        {isAccessModalOpen && (
          <UserAccessManagerModal
            isOpen={isAccessModalOpen}
            onClose={() => setIsAccessModalOpen(false)}
          />
        )}
        <AdminPinOverrideModal
          isOpen={pinOverrideModal.isOpen}
          onClose={() => setPinOverrideModal(prev => ({ ...prev, isOpen: false }))}
          onSuccess={pinOverrideModal.onSuccess}
          actionTitle={pinOverrideModal.title}
          requiredRole={pinOverrideModal.requiredRole}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans antialiased" id="main-app-container">
      {/* Decorative Record Lines in Background */}
      <div className="absolute top-0 left-0 right-0 h-[280px] bg-gradient-to-b from-indigo-50/50 via-transparent to-transparent pointer-events-none z-0" />

      {/* Main Container */}
      <div className="max-w-7xl mx-auto px-4 py-6 relative z-10 space-y-6">
        
        {/* Header Section */}
        <header className="flex flex-col md:flex-row items-start md:items-center justify-between bg-white border border-slate-200 rounded-2xl p-5 shadow-sm gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-13 w-13 rounded-2xl bg-amber-500/10 p-1 border border-amber-500/20 flex items-center justify-center shadow-md shrink-0 overflow-hidden">
              <img 
                src={logoColor} 
                alt="Valdir Discos" 
                className="w-full h-full object-contain rounded-xl"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = "/valdir-logo-color.jpg";
                }}
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-black tracking-tight text-slate-950 flex items-center gap-2">
                  Valdir Discos
                </h1>
                <span className="text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-md">
                  Intranet / PDV
                </span>
                <span className="hidden sm:inline-block text-[11px] text-amber-700 font-serif italic">
                  Disco é cultura.
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Gestão Integrada de Acervo, Frente de Caixa & Vendas Omnichannel
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* View Online Store Button */}
            <button
              type="button"
              onClick={() => {
                setPreviewStorefrontOverride(true);
                setAppMode('storefront');
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-xs font-black text-amber-900 transition-all cursor-pointer shadow-xs"
              title="Visualizar a Loja Virtual Pública dos Clientes"
            >
              <Globe className="h-4 w-4 text-amber-700" />
              <span>Loja Online</span>
            </button>

            {/* Quick POS Cart Button */}
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer shadow-sm ${
                cartItems.length > 0
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-200 ring-2 ring-emerald-400/40'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
              }`}
              title="Abrir Carrinho de Vendas Físicas / Balcão"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">Carrinho PDV</span>
              {cartItems.length > 0 && (
                <span className="bg-slate-950 text-emerald-400 text-[10px] px-1.5 py-0.5 rounded-full font-black">
                  {cartItems.length}
                </span>
              )}
            </button>

            {/* Quick POS / Barcode Scanner Modal Button */}
            <button
              type="button"
              onClick={() => setIsScannerOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
              title="Abrir Leitor de Código de Barras / QR Code e Frente de Caixa (PDV)"
            >
              <Scan className="h-4 w-4" />
              <span className="hidden sm:inline">Leitor PDV</span>
            </button>

            {release && (
              <button
                type="button"
                onClick={handleResetWorkspace}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-600 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Limpar
              </button>
            )}

            {/* Authorization & User Profile Header Badge */}
            <UserHeaderBadge 
              onOpenAccessModal={() => setIsAccessModalOpen(true)}
              onLogoutAndLock={() => setAppMode('storefront')}
              onOpenPinModal={() => setIsIntranetAuthModalOpen(true)}
              onOpenLogoUploadModal={() => setIsLogoUploadModalOpen(true)}
            />
          </div>
        </header>

        {/* Maintenance / WhatsApp Banner Alert in Intranet */}
        {maintenanceMode && (
          <div className="bg-gradient-to-r from-amber-500/15 via-amber-400/10 to-amber-50/40 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black text-sm shrink-0 shadow-sm">
                ⚡
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black text-amber-950">
                    Modo Em Construção & Atendimento WhatsApp Ativo no Domínio
                  </span>
                  <span className="text-[10px] bg-amber-200 text-amber-950 font-bold px-2 py-0.5 rounded-full">
                    Domínio Protegido Contra Quedas
                  </span>
                </div>
                <p className="text-[11px] text-amber-900/90 mt-0.5">
                  Seus clientes veem a página rápida com botão direto para seu WhatsApp e os 4 selos de qualidade Valdir Discos (Goldmine sob luz forte, higienização profissional e embalagem blindada). Você pode cadastrar discos normalmente!
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPreviewStorefrontOverride(true);
                  setAppMode('storefront');
                }}
                className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-amber-300 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
              >
                Ver Vitrine Completa
              </button>
              <button
                type="button"
                onClick={() => handleToggleMaintenanceMode(false)}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-xs"
              >
                Desativar e Abrir Loja
              </button>
            </div>
          </div>
        )}

        {/* Core Main Tab Navigation + Compact Extra Tools */}
        <div className="space-y-2">
          <div className="flex bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm overflow-x-auto whitespace-nowrap gap-1 items-center" id="main-tabs-selector">
            <button
              type="button"
              onClick={() => { setMainTab('announce'); setShowMoreTabs(false); }}
              className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mainTab === 'announce'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Sparkles className="h-4 w-4" />
              <span>Extrair / Cadastrar</span>
            </button>

            <button
              type="button"
              onClick={() => { setMainTab('catalog'); setShowMoreTabs(false); }}
              className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mainTab === 'catalog'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Database className="h-4 w-4" />
              <span>Estoque</span>
              {savedListings.length > 0 && (
                <span className={`px-1.5 py-0.5 text-[9px] font-black rounded-md ${
                  mainTab === 'catalog' ? 'bg-white text-indigo-700' : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}>
                  {savedListings.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => { setMainTab('store_pos'); setShowMoreTabs(false); }}
              className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mainTab === 'store_pos'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-200'
                  : 'text-slate-600 hover:text-emerald-700 hover:bg-emerald-50/60'
              }`}
            >
              <Store className="h-4 w-4" />
              <span>PDV Balcão</span>
            </button>

            <button
              type="button"
              onClick={() => { setMainTab('online_orders'); setShowMoreTabs(false); }}
              className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mainTab === 'online_orders'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <ShoppingBag className="h-4 w-4" />
              <span>Pedidos</span>
              {customerOrders.length > 0 && (
                <span className={`px-1.5 py-0.5 text-[9px] font-black rounded-md ${
                  mainTab === 'online_orders' ? 'bg-amber-400 text-slate-900' : 'bg-amber-100 text-amber-900 border border-amber-200'
                }`}>
                  {customerOrders.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => { setMainTab('marketplaces'); setShowMoreTabs(false); }}
              className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mainTab === 'marketplaces'
                  ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-orange-200'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-orange-50/60'
              }`}
            >
              <Zap className="h-4 w-4" />
              <span>Shopee / ML</span>
            </button>

            <button
              type="button"
              onClick={() => { setMainTab('clients'); setShowMoreTabs(false); }}
              className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mainTab === 'clients'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <User className="h-4 w-4" />
              <span>Clientes</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMoreTabs(prev => !prev)}
              className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-all cursor-pointer shrink-0 border ${
                showMoreTabs || mainTab === 'omnichannel' || mainTab === 'playlists' || mainTab === 'digital_storage'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
              title="Ferramentas extras: Canais, Playlists, Música Digital e Modo WhatsApp"
            >
              <span>Mais</span>
              {showMoreTabs ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>

          {showMoreTabs && (
            <div className="bg-white border border-slate-200 rounded-2xl p-2 flex flex-wrap items-center gap-2 shadow-sm">
              <button
                type="button"
                onClick={() => { setMainTab('omnichannel'); setShowMoreTabs(false); }}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  mainTab === 'omnichannel' ? 'bg-indigo-600 text-white' : 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                }`}
              >
                <Globe className="h-3.5 w-3.5" /> Canais / Omnichannel
              </button>
              <button
                type="button"
                onClick={() => { setMainTab('playlists'); setShowMoreTabs(false); }}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  mainTab === 'playlists' ? 'bg-indigo-600 text-white' : 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                }`}
              >
                <ListMusic className="h-3.5 w-3.5" /> Playlists / Sets
              </button>
              <button
                type="button"
                onClick={() => { setMainTab('digital_storage'); setShowMoreTabs(false); }}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  mainTab === 'digital_storage' ? 'bg-indigo-600 text-white' : 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                }`}
              >
                <Cloud className="h-3.5 w-3.5" /> Música Digital & Nuvem
              </button>
              <button
                type="button"
                onClick={() => handleToggleMaintenanceMode(!maintenanceMode)}
                className={`ml-auto px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border ${
                  maintenanceMode
                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${maintenanceMode ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                {maintenanceMode ? 'Modo WhatsApp Ativo' : 'Vitrine Aberta'}
              </button>
            </div>
          )}
        </div>

        {/* Global Notifications */}
        <AnimatePresence mode="popLayout">
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-start gap-2.5 shadow-sm"
              id="error-alert"
            >
              <AlertTriangle className="h-4.5 w-4.5 text-red-500 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold text-red-900">Ops, algo deu errado:</span>
                <p className="leading-relaxed">{error}</p>
              </div>
            </motion.div>
          )}

          {successMsg && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2 shadow-sm"
              id="success-toast"
            >
              <span className="h-2 w-2 bg-emerald-500 rounded-full shrink-0" />
              <span>{successMsg}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <Suspense fallback={<div className="py-12 flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-indigo-600" /></div>}>
        {mainTab === 'store_pos' ? (
          <PhysicalStorePos
            listings={savedListings}
            customers={customers}
            cartItems={cartItems}
            salesOrders={salesOrders}
            onAddToCart={handleAddToCart}
            onRemoveFromCart={handleRemoveFromCart}
            onUpdateCartDiscount={handleUpdateCartDiscount}
            onClearCart={handleClearCart}
            onCompleteSale={handleCompleteSale}
            onRefundSale={handleRefundSale}
            onAddCustomer={handleAddCustomer}
            onOpenThermalPrint={(item) => setThermalPrintListing(item)}
            onSelectListing={(item) => {
              handleSelectListing(item);
              setMainTab('announce');
            }}
          />
        ) : mainTab === 'online_orders' ? (
          <OnlineOrdersIntranetTab />
        ) : mainTab === 'marketplaces' ? (
          <MarketplaceIntegrationHub
            listings={savedListings}
            onUpdateListing={handleUpdateListing}
            onOpenThermalPrint={(item) => setThermalPrintListing(item)}
            onSelectListing={(item) => {
              handleSelectListing(item);
              setMainTab('announce');
            }}
          />
        ) : mainTab === 'digital_storage' ? (
          <DigitalMusicManager
            albums={digitalAlbums}
            onSaveAlbum={handleSaveDigitalAlbum}
            onDeleteAlbum={handleDeleteDigitalAlbum}
            storageProviders={storageProviders}
            onSaveStorageProvider={handleSaveStorageProvider}
            onDeleteStorageProvider={handleDeleteStorageProvider}
          />
        ) : mainTab === 'omnichannel' ? (
          <StoreOmnichannelManager
            listings={savedListings}
            onUpdateListing={handleUpdateListing}
            onOpenScanner={() => setIsScannerOpen(true)}
            onOpenThermalPrint={(item) => setThermalPrintListing(item)}
            onSelectListing={(item) => {
              handleSelectListing(item);
              setMainTab('announce');
            }}
          />
        ) : mainTab === 'announce' ? (
          <>
            {/* Input Extraction Panel */}
            <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4" id="input-extraction-section">
              {/* Active Workspace Status Banner & Extrair Novo Button */}
              {release && (
                <div className={`border rounded-xl p-3 sm:px-4 flex flex-col sm:flex-row items-center justify-between gap-3 transition-all ${
                  isSavedSuccess
                    ? 'bg-emerald-50/90 border-emerald-300 shadow-xs'
                    : 'bg-slate-50 border-slate-200'
                }`}>
                  <div className="flex items-center gap-3 min-w-0 w-full sm:w-auto">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
                      isSavedSuccess ? 'bg-emerald-600 text-white' : 'bg-indigo-600 text-white'
                    }`}>
                      {isSavedSuccess ? <CheckCircle className="h-5 w-5" /> : <Disc className="h-5 w-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-black text-slate-900 truncate">
                          {release.artist} - {release.title}
                        </span>
                        {isSavedSuccess ? (
                          <span className="text-[10px] bg-emerald-200 text-emerald-950 font-extrabold px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0">
                            <Check className="h-3 w-3" /> Anúncio Salvo
                          </span>
                        ) : activeListingId ? (
                          <span className="text-[10px] bg-slate-200 text-slate-800 font-bold px-2 py-0.5 rounded-full shrink-0">
                            Carregado do Catálogo
                          </span>
                        ) : (
                          <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full shrink-0">
                            Em Edição
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium">
                        {isSavedSuccess
                          ? 'O disco atual foi gravado com sucesso! Clique ao lado para extrair o próximo.'
                          : 'Disco carregado no editor abaixo. Você pode salvá-lo ou iniciar uma nova extração.'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleStartNewExtraction}
                    className={`w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md shrink-0 active:scale-95 ${
                      isSavedSuccess
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 ring-2 ring-amber-300 animate-pulse'
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-100'
                    }`}
                    title="Limpar campos e extrair um novo disco"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Extrair Novo</span>
                  </button>
                </div>
              )}

              {/* Mode Tabs */}
              <div className="flex border-b border-slate-100 overflow-x-auto whitespace-nowrap scrollbar-none">
            <button
              onClick={() => { setActiveTab('url'); setError(null); }}
              className={`pb-3 text-xs font-bold px-4 border-b-2 transition-all cursor-pointer ${
                activeTab === 'url'
                  ? 'border-indigo-600 text-indigo-600 font-black'
                  : 'border-transparent text-slate-400 hover:text-slate-600'
              }`}
            >
              Buscar por Link do Discogs
            </button>
            <button
              onClick={() => { setActiveTab('manual'); setError(null); }}
              className={`pb-3 text-xs font-bold px-4 border-b-2 transition-all cursor-pointer ${
                activeTab === 'manual'
                  ? 'border-indigo-600 text-indigo-600 font-black'
                  : 'border-transparent text-slate-400 hover:text-slate-600'
              }`}
            >
              Pesquisa Inteligente por Nome (Sem Link)
            </button>
            <button
              onClick={() => { setActiveTab('custom_manual'); setError(null); }}
              className={`pb-3 text-xs font-bold px-4 border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'custom_manual'
                  ? 'border-indigo-600 text-indigo-600 font-black'
                  : 'border-transparent text-slate-400 hover:text-slate-600'
              }`}
            >
              <Disc className="h-3.5 w-3.5" />
              Cadastro Manual Direto
            </button>
            <button
              onClick={() => { setActiveTab('batch'); setError(null); }}
              className={`pb-3 text-xs font-bold px-4 border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'batch'
                  ? 'border-indigo-600 text-indigo-600 font-black'
                  : 'border-transparent text-slate-400 hover:text-slate-600'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              Importação em Lote (Fila)
            </button>
            <button
              onClick={() => { setActiveTab('lote'); setError(null); }}
              className={`pb-3 text-xs font-bold px-4 border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'lote'
                  ? 'border-amber-500 text-amber-600 font-black'
                  : 'border-transparent text-slate-400 hover:text-slate-600'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              Montar Lote (4 Discos)
            </button>
          </div>

          {activeTab === 'lote' ? (
            <LoteRegistrationForm
              catalogListings={savedListings}
              onSaveLote={async (newLote) => {
                await handleUpdateListing(newLote);
                setSuccessMsg(`Lote "${newLote.release.title}" cadastrado com sucesso com foto composta!`);
                setMainTab('catalog');
              }}
              onCancel={() => setActiveTab('custom_manual')}
            />
          ) : activeTab === 'custom_manual' ? (
            <ManualRegistrationForm
              onComplete={async ({ release: newRel, condition: newCond, pricing: newPrice, drawer: newDraw, description: newDesc, coverImage: newCov, isGarimpo: newGarimpo, garimpoDetails: newGarimpoDetails, isOnlineExclusive: newExclusive, onlineExclusiveDetails: newExclusiveDetails, isDoubleAlbum: newDouble, isBoxSet: newBox, isSpecialEdition: newSpecial, isGatefold: newGate, specialEditionDetails: newSpecialDetails }) => {
                setError(null);
                setRelease(newRel);
                setCondition(newCond);
                setPricing(newPrice);
                setDrawer(newDraw);
                setIsGarimpo(Boolean(newGarimpo));
                setGarimpoDetails(newGarimpoDetails || '');
                setIsOnlineExclusive(Boolean(newExclusive));
                setOnlineExclusiveDetails(newExclusiveDetails || '');
                setIsDoubleAlbum(Boolean(newDouble));
                setIsBoxSet(Boolean(newBox));
                setIsSpecialEdition(Boolean(newSpecial));
                setIsGatefold(Boolean(newGate));
                setSpecialEditionDetails(newSpecialDetails || '');
                const chosenChannels: SalesChannel[] = newExclusive
                  ? ['online_store']
                  : ['physical_store', 'online_store', 'shopee', 'mercadolivre'];
                setActiveSalesChannels(chosenChannels);

                let finalCov = newCov;
                if (finalCov && finalCov.startsWith('data:') && finalCov.length > 450_000) {
                  try {
                    finalCov = await compressImage(finalCov, 750, 750, 0.7);
                  } catch {}
                }

                if (finalCov) {
                  setCustomImages([finalCov]);
                  setActiveCover(finalCov);
                  setCoverSource('real');
                  newRel.coverImage = finalCov;
                } else {
                  setCustomImages([]);
                  setActiveCover(newRel.coverImage || '');
                  setCoverSource('discogs');
                }

                const calcPrice = newPrice.directPrice || newPrice.basePriceBrl;
                const generatedAds = buildLocalMarketplaceAds({
                  release: { ...newRel, notes: newDesc || newRel.notes },
                  condition: newCond,
                  pricing: newPrice,
                  drawer: newDraw,
                  isGarimpo: Boolean(newGarimpo),
                  garimpoDetails: newGarimpoDetails
                });

                setShopeeListing(generatedAds.shopee);
                setMercadoLivreListing(generatedAds.mercadolivre);

                // Immediately persist the manually registered item to local catalog + Firestore
                const id = `list_${Date.now()}`;
                const barcode = `VD-${String(id || '').replace('list_', '').slice(-8)}`;
                const manualSavedListing: SavedListing = stripUndefined({
                  id,
                  release: newRel,
                  condition: newCond,
                  pricing: { ...newPrice, basePriceBrl: calcPrice, directPrice: calcPrice, mode: 'direct' },
                  shopee: generatedAds.shopee,
                  mercadolivre: generatedAds.mercadolivre,
                  createdAt: new Date().toISOString(),
                  drawer: newDraw || undefined,
                  customImages: finalCov ? [finalCov] : undefined,
                  status: 'available',
                  barcode,
                  salesChannels: chosenChannels,
                  promoActive: newPrice.promoActive || undefined,
                  discountPercent: newPrice.discountPercent,
                  originalPrice: newPrice.originalPrice,
                  promoBadge: newPrice.promoBadge,
                  bonusDescription: newPrice.bonusDescription,
                  isGarimpo: Boolean(newGarimpo) || undefined,
                  garimpoDetails: newGarimpo ? newGarimpoDetails : undefined,
                  isOnlineExclusive: Boolean(newExclusive) || undefined,
                  onlineExclusiveDetails: newExclusive ? newExclusiveDetails : undefined,
                  isDoubleAlbum: Boolean(newDouble) || undefined,
                  isBoxSet: Boolean(newBox) || undefined,
                  isSpecialEdition: Boolean(newSpecial) || undefined,
                  isGatefold: Boolean(newGate) || undefined,
                  specialEditionDetails: newSpecialDetails || undefined
                });

                setActiveListingId(id);
                const updatedList = [manualSavedListing, ...savedListings];
                setSavedListings(updatedList);
                persistListingsCacheSafe(updatedList);

                try {
                  await setDoc(doc(db, 'listings', id), manualSavedListing);
                  setIsSavedSuccess(true);
                  setSuccessMsg(`✓ Disco "${newRel.artist} - ${newRel.title}" cadastrado e publicado online com sucesso!`);
                } catch (saveErr: any) {
                  console.error('Erro ao salvar disco manual no Firestore:', saveErr);
                  setError(`Disco preparado no editor e salvo neste dispositivo, mas falhou ao enviar para a nuvem: ${saveErr?.message || 'verifique sua conexão'}`);
                }
              }}
            />
          ) : activeTab !== 'batch' ? (
            <form onSubmit={handleExtract} className="space-y-4">
              {activeTab === 'url' ? (
                 <div className="space-y-1.5">
                   <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cole o link da Release do Discogs</label>
                   <div className="flex flex-col sm:flex-row gap-2">
                     <input
                       id="discogs-url-input"
                       type="text"
                       placeholder="Ex: https://www.discogs.com/release/249504 ou 249504"
                       value={discogsUrl}
                       onChange={(e) => setDiscogsUrl(e.target.value)}
                       disabled={loading}
                       className="flex-1 px-4 py-2.5 bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-none rounded-xl text-sm text-slate-700 transition-all placeholder-slate-400 disabled:opacity-50"
                     />
                     <button
                       type="submit"
                       disabled={loading}
                       className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400/50 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer flex-shrink-0 shadow-lg shadow-indigo-100"
                     >
                       {loading ? (
                         <>
                           <RefreshCw className="h-4 w-4 animate-spin" />
                           Extraindo...
                         </>
                       ) : (
                         <>
                           <Disc className="h-4 w-4" />
                           Extrair Detalhes
                         </>
                       )}
                     </button>
                     {release && (
                       <button
                         type="button"
                         onClick={handleStartNewExtraction}
                         className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer flex-shrink-0 shadow-sm"
                         title="Limpar o disco atual e extrair um novo"
                       >
                         <Plus className="h-4 w-4" />
                         <span>Extrair Novo</span>
                       </button>
                     )}
                   </div>
                   <p className="text-[10px] text-slate-400 leading-relaxed">
                     Dica: Você também pode colar apenas o número ID da Release (ex: <code className="text-slate-600 bg-slate-100 px-1 py-0.5 rounded border border-slate-200">249504</code>). Links de Masters também são resolvidos para a edição principal.
                   </p>
                 </div>
              ) : (
                 <div className="space-y-1.5">
                   <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Artista, Nome do Álbum e Formato</label>
                   <div className="flex flex-col sm:flex-row gap-2">
                     <input
                       id="discogs-manual-input"
                       type="text"
                       placeholder="Ex: Legião Urbana - Dois (Vinil 1986 EMI) ou Queen - Greatest Hits (CD)"
                       value={manualQuery}
                       onChange={(e) => setManualQuery(e.target.value)}
                       disabled={loading}
                       className="flex-1 px-4 py-2.5 bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-none rounded-xl text-sm text-slate-700 transition-all placeholder-slate-400 disabled:opacity-50"
                     />
                     <button
                       type="submit"
                       disabled={loading}
                       className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer flex-shrink-0 shadow-lg shadow-indigo-100"
                     >
                       {loading ? (
                         <>
                           <RefreshCw className="h-4 w-4 animate-spin" />
                           Gerando Dados...
                         </>
                       ) : (
                         <>
                           <Sparkles className="h-4 w-4 text-indigo-200" />
                           Localizar com IA
                         </>
                       )}
                     </button>
                     {release && (
                       <button
                         type="button"
                         onClick={handleStartNewExtraction}
                         className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer flex-shrink-0 shadow-sm"
                         title="Limpar o disco atual e extrair um novo"
                       >
                         <Plus className="h-4 w-4" />
                         <span>Extrair Novo</span>
                       </button>
                     )}
                   </div>
                   <p className="text-[10px] text-slate-400 leading-relaxed">
                     Excelente para quando você não tem o link em mãos. Nossa inteligência artificial pesquisa nos registros históricos musicais para reconstituir a tracklist original, ano, gravadora e catalogação exatos.
                   </p>
                 </div>
              )}
  
              {/* Shared Loc Input Section */}
              <div className="pt-3 border-t border-slate-100" id="extraction-gaveta-section">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <span className="bg-indigo-600 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase tracking-wider shadow-sm">
                    Loc
                  </span>
                  <label className="text-xs font-bold text-slate-700">Onde você vai guardar este produto?</label>
                </div>
                <input
                  type="text"
                  placeholder="Ex: 4, Prateleira B-3, Caixa 10... (Opcional)"
                  value={drawer}
                  onChange={(e) => handleDrawerChange(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:bg-white focus:outline-none rounded-xl text-sm text-slate-700 transition-all placeholder-slate-400 font-medium"
                />
                <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">
                  A localização (Loc) será adicionada automaticamente no fim do título do Mercado Livre (máx 60c) e Shopee (120c), além do topo da descrição.
                </p>
              </div>
            </form>
          ) : (
            <form onSubmit={handleProcessBatch} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block">Fila de Links do Discogs ou Artistas/Álbuns (Um por linha)</label>
                <textarea
                  rows={5}
                  disabled={isProcessingBatch}
                  value={batchText}
                  onChange={(e) => setBatchText(e.target.value)}
                  placeholder="Ex:&#10;https://www.discogs.com/release/249504-The-Beatles-Abbey-Road&#10;249504&#10;Pink Floyd - Dark Side of the Moon&#10;Queen - Greatest Hits"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:bg-white focus:outline-none rounded-xl text-sm text-slate-700 transition-all font-mono placeholder-slate-400 disabled:opacity-60"
                />
                <p className="text-[10px] text-slate-400 leading-relaxed">
                  Insira URLs do Discogs, IDs de lançamentos ou termos de pesquisa inteligentes. Cada linha representa um item que será extraído, terá anúncio gerado por IA e será salvo automaticamente no banco de dados!
                </p>
              </div>

              {/* Batch Presets Configuration */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 block">Loc de Destino (Gaveta)</label>
                  <input
                    type="text"
                    disabled={isProcessingBatch}
                    placeholder="Ex: Gaveta C"
                    value={batchLoc}
                    onChange={(e) => setBatchLoc(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-indigo-500 text-slate-700 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 block">Preset: Estado da Mídia</label>
                  <select
                    disabled={isProcessingBatch}
                    value={batchMediaPreset}
                    onChange={(e) => setBatchMediaPreset(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-indigo-500 text-slate-600 outline-none cursor-pointer"
                  >
                    <option value="NM">NM (Como Novo)</option>
                    <option value="VG+">VG+ (Excelente/Muito Bom +)</option>
                    <option value="VG">VG (Muito Bom)</option>
                    <option value="G+">G+ (Bom/Razoável +)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 block">Preset: Estado da Capa</label>
                  <select
                    disabled={isProcessingBatch}
                    value={batchSleevePreset}
                    onChange={(e) => setBatchSleevePreset(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-indigo-500 text-slate-600 outline-none cursor-pointer"
                  >
                    <option value="NM">NM (Como Nova)</option>
                    <option value="VG+">VG+ (Excelente/Muito Boa +)</option>
                    <option value="VG">VG (Muito Boa)</option>
                    <option value="G+">G+ (Boa/Razoável +)</option>
                  </select>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 pt-2 justify-end">
                {isProcessingBatch ? (
                  <button
                    type="button"
                    onClick={handleCancelBatch}
                    className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md shadow-rose-100"
                  >
                    <span className="h-2 w-2 bg-white rounded-full" />
                    Parar Processamento
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-indigo-100"
                  >
                    <Database className="h-4 w-4" />
                    Iniciar Processamento em Lote
                  </button>
                )}
              </div>

              {/* Queue Progress Dashboard */}
              {batchItems.length > 0 && (
                <div className="mt-4 border border-slate-100 bg-slate-50/50 rounded-xl p-4 space-y-3 text-left">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-800 uppercase tracking-wider">Status da Fila ({batchItems.filter(i => i.status === 'completed').length} de {batchItems.length} concluídos)</span>
                    {isProcessingBatch && (
                      <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-2.5 py-0.5 rounded-full animate-pulse">Processando Fila...</span>
                    )}
                  </div>
                  
                  {/* Progress Bar */}
                  <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className="bg-indigo-600 h-1.5 rounded-full transition-all duration-500"
                      style={{ width: `${(batchItems.filter(i => i.status === 'completed' || i.status === 'error').length / batchItems.length) * 100}%` }}
                    />
                  </div>

                  {/* List of items */}
                  <div className="max-h-[220px] overflow-y-auto space-y-1.5 pr-1 border border-slate-100 bg-white rounded-lg p-2">
                    {batchItems.map((item, index) => (
                      <div key={item.id} className="flex items-center justify-between p-2 hover:bg-slate-50 rounded-lg border border-slate-100 text-xs transition-colors">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="text-slate-400 font-bold font-mono text-[10px] w-4">{index + 1}.</span>
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-slate-700 truncate block max-w-xs sm:max-w-md" title={item.input}>{item.input}</span>
                            {item.artistAlbum && (
                              <span className="text-[10px] text-indigo-600 font-bold block truncate">{item.artistAlbum}</span>
                            )}
                            {item.error && (
                              <span className="text-[10px] text-rose-500 font-medium block truncate">⚠️ {item.error}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          {item.status === 'pending' && (
                            <span className="bg-slate-100 text-slate-600 font-bold text-[10px] px-2 py-0.5 rounded-md uppercase">Na Fila</span>
                          )}
                          {item.status === 'processing' && (
                            <span className="bg-indigo-100 text-indigo-700 font-bold text-[10px] px-2 py-0.5 rounded-md uppercase animate-pulse flex items-center gap-1">
                              <RefreshCw className="h-2.5 w-2.5 animate-spin" /> Extraindo
                            </span>
                          )}
                          {item.status === 'completed' && (
                            <div className="flex items-center gap-1.5">
                              <span className="bg-emerald-100 text-emerald-700 font-extrabold text-[10px] px-2 py-0.5 rounded-md uppercase flex items-center gap-0.5">
                                <Check className="h-3 w-3 text-emerald-600" /> Salvo
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const saved = savedListings.find(l => l.id === item.savedListingId);
                                  if (saved) {
                                    setQrModalListing(saved);
                                    setQrModalOpen(true);
                                  }
                                }}
                                className="text-[10px] bg-slate-900 hover:bg-slate-800 text-white font-bold px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer transition-all shadow-sm"
                                title="Gerar QR Code & Etiqueta de Cadastro"
                              >
                                <QrCode className="h-3 w-3 text-indigo-300" /> QR
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const saved = savedListings.find(l => l.id === item.savedListingId);
                                  if (saved) {
                                    setRelease(saved.release);
                                    setCondition(saved.condition);
                                    setPricing(saved.pricing);
                                    setDrawer(saved.drawer || '');
                                    setShopeeListing(saved.shopee);
                                    setMercadoLivreListing(saved.mercadolivre);
                                    setSuccessMsg(`Carregado no Workspace: ${saved.release.title}`);
                                  }
                                }}
                                className="text-[10px] text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer underline"
                              >
                                Visualizar
                              </button>
                            </div>
                          )}
                          {item.status === 'error' && (
                            <span className="bg-rose-100 text-rose-700 font-bold text-[10px] px-2 py-0.5 rounded-md uppercase">Erro</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </form>
          )}
        </section>

        {/* Main Workspace Layout (Renders once release details are loaded) */}
        {release ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="workspace-grid">
            
            {/* LEFT COLUMN: Metadata Review and Grading (7 cols on lg) */}
            <div className="lg:col-span-5 space-y-6">
              
              {/* Album Metadata Card */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden" id="album-metadata-card">
                {/* Album Cover Area */}
                <div className="relative h-[180px] bg-slate-50 border-b border-slate-200/80 flex items-center justify-center overflow-hidden">
                  <CoverArtImg
                    src={displayCover}
                    alt={release.title}
                    className="relative h-[150px] w-[150px] object-cover shadow-xl rounded-md border border-slate-200 z-10"
                    fallback={
                      <div className="flex flex-col items-center justify-center text-slate-400 z-10 p-4">
                        <Disc className="h-14 w-14 mb-1.5 text-slate-300" />
                        <span className="text-xs text-slate-500 font-semibold">Capa não disponível</span>
                        <button
                          type="button"
                          onClick={handleFindWorkspaceCover}
                          disabled={isFetchingCover}
                          className="mt-2 px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-60"
                        >
                          {isFetchingCover ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                          <span>{isFetchingCover ? 'Buscando...' : 'Buscar Capa Online'}</span>
                        </button>
                      </div>
                    }
                  />
                  {displayCover && displayCover.trim() !== '' && (
                    <img
                      src={displayCover}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 h-full w-full object-cover blur-md opacity-35 select-none scale-110"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}

                  {/* Badges */}
                  <div className="absolute top-3 left-3 z-20 flex flex-wrap gap-1.5">
                    <span className="text-[10px] font-bold bg-slate-900/95 text-slate-100 px-2.5 py-1 rounded border border-slate-800 flex items-center gap-1.5 shadow-sm">
                      {getFormatIcon(release.formats?.[0]?.name || '')}
                      {release.formats?.[0]?.name || 'Format'}
                    </span>
                    {isImportedCountry(release.country) && (
                      <span className="text-[10px] font-extrabold bg-amber-500 text-white px-2.5 py-1 rounded border border-amber-600 flex items-center gap-1 shadow-sm uppercase tracking-wider">
                        <Globe className="h-3 w-3 shrink-0" />
                        Importado ({release.country})
                      </span>
                    )}
                    {release.isManual && (
                      <span className="text-[9px] font-bold bg-indigo-50 text-indigo-600 px-2 py-1 rounded border border-indigo-100 flex items-center gap-1 shadow-sm">
                        <Sparkles className="h-3 w-3" />
                        IA
                      </span>
                    )}
                  </div>

                  {/* Floating Price sticker on art */}
                  {showPriceOnArt && (
                    <div className="absolute bottom-4 right-4 z-30 animate-scaleUp">
                      <div className="bg-amber-400 text-slate-950 font-black px-5 py-3 rounded-2xl border-4 border-white shadow-2xl flex flex-col items-center justify-center -rotate-8 transform hover:rotate-0 transition-all duration-300">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-amber-950/90 leading-none mb-1">Preço</span>
                        <span className="text-2xl font-black leading-none font-mono text-slate-950">
                          R$ {Math.round(priceOnArtType === 'shopee' ? calculateShopeePrice(pricing) : (pricing.directPrice ?? pricing.basePriceBrl)).toFixed(0)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Album Specs Details */}
                <div className="p-5 space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Identificação do Álbum</span>
                    </div>
                    <input
                      type="text"
                      value={release.title}
                      onChange={(e) => setRelease({ ...release, title: e.target.value })}
                      placeholder="Título do Álbum"
                      className="w-full text-lg font-bold text-slate-950 tracking-tight px-2 py-1 bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent hover:border-slate-200 focus:border-indigo-400 rounded-lg focus:outline-none transition-all"
                      title="Clique para editar o título do álbum"
                    />
                    <input
                      type="text"
                      value={release.artist}
                      onChange={(e) => setRelease({ ...release, artist: e.target.value })}
                      placeholder="Artista / Banda"
                      className="w-full text-sm font-semibold text-indigo-600 px-2 py-0.5 bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent hover:border-slate-200 focus:border-indigo-400 rounded-lg focus:outline-none transition-all"
                      title="Clique para editar o artista / banda"
                    />
                  </div>

                  {/* Technical Specs Grid */}
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200/60">
                    <div>
                      <span className="text-slate-400 font-semibold block text-[10px] uppercase">Gravadora</span>
                      <input
                        type="text"
                        value={release.label || ''}
                        onChange={(e) => setRelease({ ...release, label: e.target.value })}
                        className="text-xs font-bold text-slate-700 w-full bg-white border border-slate-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        placeholder="Gravadora"
                      />
                    </div>
                    <div>
                      <span className="text-slate-400 font-semibold block text-[10px] uppercase">Catálogo</span>
                      <input
                        type="text"
                        value={release.catno || ''}
                        onChange={(e) => setRelease({ ...release, catno: e.target.value })}
                        className="text-xs font-bold text-slate-700 w-full bg-white border border-slate-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        placeholder="Catálogo"
                      />
                    </div>
                    <div>
                      <span className="text-slate-400 font-semibold block text-[10px] uppercase">Ano de Lançamento</span>
                      <input
                        type="text"
                        value={release.year || ''}
                        onChange={(e) => setRelease({ ...release, year: e.target.value })}
                        className="text-xs font-bold font-mono text-slate-700 w-full bg-white border border-slate-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        placeholder="Ano"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-slate-400 font-semibold text-[10px] uppercase">País de Origem</span>
                        {isImportedCountry(release.country) && (
                          <span className="bg-amber-100 text-amber-800 border border-amber-300 font-black text-[9px] px-1.5 py-0.2 rounded uppercase tracking-wider">
                            Importado
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        value={release.country || 'Brasil'}
                        onChange={(e) => handleCountryChange(e.target.value)}
                        className={`text-xs font-bold rounded px-2 py-1 w-full focus:outline-none focus:ring-1 focus:ring-indigo-500 border transition-all ${
                          isImportedCountry(release.country)
                            ? 'bg-amber-50/80 border-amber-300 text-amber-950 font-black'
                            : 'bg-white border-slate-200 text-slate-800'
                        }`}
                        placeholder="ex: US, Japão, UK, Brasil"
                        title="Edite o país de origem do disco"
                      />
                    </div>
                  </div>

                  {/* Observações / Descrição do Disco */}
                  <div className="space-y-1.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200/60">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1">
                        <FileText className="h-3 w-3 text-indigo-600" />
                        Observações e Detalhes do Disco
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      value={release.notes || ''}
                      onChange={(e) => {
                        const newNotes = e.target.value;
                        setRelease({ ...release, notes: newNotes });
                      }}
                      placeholder="Ex: Primeira prensagem nacional, encarte duplo incluso, selo azul..."
                      className="w-full text-xs text-slate-700 bg-white border border-slate-200 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                    />
                  </div>

                  {/* Gêneros / Estilos Tags */}
                  {(release.genres?.length || release.styles?.length) && (
                    <div className="flex flex-wrap gap-1">
                      {release.genres?.slice(0, 2).map((g, idx) => (
                        <span key={`genre-${g}-${idx}`} className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full border border-slate-200">
                          {g}
                        </span>
                      ))}
                      {release.styles?.slice(0, 2).map((s, idx) => (
                        <span key={`style-${s}-${idx}`} className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full border border-slate-200">
                          {s}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Tracklist component */}
                  <TracklistViewer 
                    tracklist={release.tracklist} 
                    isCapturing={isCapturing}
                    onUpdateTracklist={(updated) => setRelease({ ...release, tracklist: updated })}
                  />

                  {/* Export Button - Hidden during screenshot capture */}
                  {!isCapturing && (
                    <div className="pt-4 border-t border-slate-100 space-y-4">
                      {/* Selection of photo to use on the art (only if there are custom photos) */}
                      {customImages.length > 0 && (
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                            <Image className="h-4 w-4 text-indigo-500" />
                            <span>Qual foto usar na arte do álbum?</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 p-1 bg-white border border-slate-200 rounded-lg text-[10px] font-bold">
                            <button
                              type="button"
                              onClick={() => {
                                setCoverSource('discogs');
                                setActiveCover(release?.coverImage || '');
                              }}
                              className={`py-1.5 rounded-md transition-all cursor-pointer ${
                                coverSource === 'discogs'
                                  ? 'bg-indigo-600 text-white shadow-sm font-black'
                                  : 'text-slate-500 hover:text-slate-700'
                              }`}
                            >
                              Foto do Discogs
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCoverSource('real');
                                if (customImages.length > 0 && (!activeCover || !customImages.includes(activeCover))) {
                                  setActiveCover(customImages[0]);
                                }
                              }}
                              className={`py-1.5 rounded-md transition-all cursor-pointer ${
                                coverSource === 'real'
                                  ? 'bg-indigo-600 text-white shadow-sm font-black'
                                  : 'text-slate-500 hover:text-slate-700'
                              }`}
                            >
                              Foto Real do Produto
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Toggle to include price on the art */}
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="flex items-center gap-2 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={showPriceOnArt}
                              onChange={(e) => setShowPriceOnArt(e.target.checked)}
                              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/50"
                            />
                            <span className="text-xs font-bold text-slate-700">Inserir preço na arte do álbum</span>
                          </label>
                        </div>
                        
                        {showPriceOnArt && (
                          <div className="grid grid-cols-2 gap-1.5 p-1 bg-white border border-slate-200 rounded-lg text-[10px] font-bold">
                            <button
                              type="button"
                              onClick={() => setPriceOnArtType('shopee')}
                              className={`py-1.5 rounded-md transition-all cursor-pointer ${
                                priceOnArtType === 'shopee'
                                  ? 'bg-indigo-600 text-white shadow-sm font-black'
                                  : 'text-slate-500 hover:text-slate-700'
                              }`}
                            >
                              Preço Shopee (R$ {Math.round(calculateShopeePrice(pricing))})
                            </button>
                            <button
                              type="button"
                              onClick={() => setPriceOnArtType('direct')}
                              className={`py-1.5 rounded-md transition-all cursor-pointer ${
                                priceOnArtType === 'direct'
                                  ? 'bg-emerald-600 text-white shadow-sm font-black'
                                  : 'text-slate-500 hover:text-slate-700'
                              }`}
                            >
                              Direto/WhatsApp (R$ {Math.round(pricing.directPrice ?? pricing.basePriceBrl)})
                            </button>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleExportImage}
                        disabled={exportingImage}
                        className="w-full py-2.5 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md shadow-indigo-100 disabled:opacity-50"
                      >
                        {exportingImage ? (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            Gerando Foto...
                          </>
                        ) : (
                          <>
                            <Camera className="h-3.5 w-3.5" />
                            Gerar Foto do Álbum (WhatsApp / Redes)
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Seção da Biografia do Artista (via Discogs) */}
              {artistBio && artistBio.bio && artistBio.bio.trim() !== '' && (
                <div 
                  className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3.5 transition-all"
                  id="artist-discogs-bio-card"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-8 w-8 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                        <User className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-xs font-bold text-slate-900 tracking-tight">
                            Biografia do Artista
                          </h3>
                          <span className="text-[9px] font-black bg-slate-900 text-white px-1.5 py-0.5 rounded tracking-wider uppercase">
                            Discogs
                          </span>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {artistBio.artist}
                          {artistBio.realname && artistBio.realname.toLowerCase() !== artistBio.artist.toLowerCase() ? ` (${artistBio.realname})` : ''}
                        </span>
                      </div>
                    </div>

                    {artistBio.discogsUrl && (
                      <a
                        href={artistBio.discogsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 shrink-0 hover:underline"
                        title="Ver perfil oficial no Discogs"
                      >
                        <span>Discogs</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  <div className="flex gap-3.5 items-start">
                    {artistBio.profileImage && (
                      <img
                        src={artistBio.profileImage}
                        alt={artistBio.artist}
                        className="h-16 w-16 rounded-xl object-cover border border-slate-200 shrink-0 shadow-xs mt-0.5"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div className="space-y-2 flex-1 min-w-0">
                      <p className={`text-xs text-slate-600 leading-relaxed whitespace-pre-line ${!isBioExpanded && artistBio.bio.length > 280 ? 'line-clamp-4' : ''}`}>
                        {artistBio.bio}
                      </p>
                      {artistBio.bio.length > 280 && (
                        <button
                          type="button"
                          onClick={() => setIsBioExpanded(!isBioExpanded)}
                          className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer pt-0.5"
                        >
                          {isBioExpanded ? (
                            <>
                              <span>Recolher</span>
                              <ChevronUp className="h-3 w-3" />
                            </>
                          ) : (
                            <>
                              <span>Ler biografia completa</span>
                              <ChevronDown className="h-3 w-3" />
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Fotos Reais do Produto Card */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4" id="workspace-photos-card">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 gap-2">
                  <div className="flex items-center gap-2">
                    <Camera className="h-5 w-5 text-indigo-600" />
                    <h3 className="text-sm font-bold text-slate-800">Fotos Reais do Produto</h3>
                    {customImages.length > 0 && (
                      <span className="text-[10px] font-bold bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full border border-indigo-100">
                        {customImages.length} foto(s)
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleFindWorkspaceCover}
                    disabled={isFetchingCover}
                    className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                    title="Procurar capa oficial automaticamente pela Internet"
                  >
                    {isFetchingCover ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                    <span>{isFetchingCover ? 'Buscando...' : 'Buscar Capa'}</span>
                  </button>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Por padrão, o app exibe e exporta a arte oficial do disco. Se quiser, você pode buscar a capa online ou carregar as fotos reais do seu exemplar abaixo.
                </p>

                {/* Upload Trigger Area */}
                <div className="relative group border-2 border-dashed border-slate-200 hover:border-indigo-400 rounded-xl p-4 transition-all bg-slate-50 hover:bg-indigo-50/20 text-center cursor-pointer">
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    id="real-photo-file-input"
                  />
                  <div className="space-y-1.5 pointer-events-none">
                    <div className="mx-auto h-8 w-8 rounded-full bg-white flex items-center justify-center text-slate-400 group-hover:text-indigo-600 group-hover:scale-105 transition-all shadow-sm">
                      <Upload className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-700 block">Carregar Fotos Reais</span>
                      <span className="text-[9px] text-slate-400">Clique ou arraste imagens aqui (Max 5MB cada)</span>
                    </div>
                  </div>
                </div>

                {/* Image Selection Switcher / Caixa de Seleção */}
                {customImages.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                      Qual foto você está usando agora? (Identificação)
                    </span>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50 transition-colors select-none">
                        <input
                          type="radio"
                          name="photoSourceMain"
                          checked={coverSource === 'discogs'}
                          onChange={() => {
                            setCoverSource('discogs');
                            setActiveCover(release?.coverImage || '');
                          }}
                          className="h-4 w-4 text-indigo-600 border-slate-300 focus:ring-indigo-500"
                        />
                        <span className="text-xs font-bold text-slate-700">Foto do Discogs</span>
                      </label>
                      <label className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50 transition-colors select-none">
                        <input
                          type="radio"
                          name="photoSourceMain"
                          checked={coverSource === 'real'}
                          onChange={() => {
                            setCoverSource('real');
                            if (customImages.length > 0 && (!activeCover || !customImages.includes(activeCover))) {
                              setActiveCover(customImages[0]);
                            }
                          }}
                          className="h-4 w-4 text-indigo-600 border-slate-300 focus:ring-indigo-500"
                        />
                        <span className="text-xs font-bold text-slate-700">Fotos Reais</span>
                      </label>
                    </div>
                  </div>
                )}

                {/* Previews and Cover Selector Grid */}
                {(release.coverImage || customImages.length > 0) && (
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Selecione a Foto Ativa (para exibir/exportar):
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {/* Default Discogs Cover option */}
                      {release.coverImage && release.coverImage.trim() !== '' && (
                        <div 
                          onClick={() => {
                            setActiveCover(release.coverImage || '');
                            setCoverSource('discogs');
                          }}
                          className={`relative aspect-square rounded-lg overflow-hidden border-2 cursor-pointer transition-all shadow-sm ${
                            coverSource === 'discogs'
                              ? 'border-indigo-600 ring-2 ring-indigo-500/20 scale-95'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <img 
                            src={release.coverImage} 
                            alt="Capa Oficial" 
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                          />
                          <span className="absolute bottom-0 inset-x-0 text-[8px] font-extrabold text-white bg-slate-900/80 py-0.5 text-center leading-none">
                            Discogs
                          </span>
                        </div>
                      )}

                      {/* Custom uploaded images */}
                      {customImages.filter(img => img && img.trim() !== '').map((img, idx) => (
                        <div key={idx} className="relative group aspect-square">
                          <div 
                            onClick={() => {
                              setActiveCover(img);
                              setCoverSource('real');
                            }}
                            className={`w-full h-full rounded-lg overflow-hidden border-2 cursor-pointer transition-all shadow-sm ${
                              coverSource === 'real' && activeCover === img
                                ? 'border-indigo-600 ring-2 ring-indigo-500/20 scale-95'
                                : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <img 
                              src={img} 
                              alt={`Foto Real ${idx + 1}`} 
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-0 inset-x-0 text-[8px] font-extrabold text-white bg-indigo-900/85 py-0.5 text-center leading-none">
                              Foto {idx + 1}
                            </span>
                          </div>

                          {/* Delete button (shows on hover) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveImage(idx);
                            }}
                            className="absolute -top-1.5 -right-1.5 bg-rose-500 hover:bg-rose-600 text-white rounded-full p-1 cursor-pointer shadow-md transition-transform hover:scale-110 z-20"
                            title="Remover foto"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Editable Loc (Storage Location) Card */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3" id="workspace-gaveta-card">
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <span className="bg-indigo-600 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase tracking-wider shadow-sm">
                    Loc
                  </span>
                  <h3 className="text-sm font-bold text-slate-800">Localização de Armazenamento</h3>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Defina a Localização (Loc) deste produto
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: 4, Prateleira B-3, Caixa 10..."
                    value={drawer}
                    onChange={(e) => handleDrawerChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:bg-white focus:outline-none rounded-xl text-sm text-slate-700 transition-all placeholder-slate-400 font-semibold"
                  />
                  <p className="text-[10px] text-slate-400 mt-1.5 leading-relaxed">
                    Clique em <strong className="text-slate-600 font-bold">Atualizar Anúncio</strong> à direita para aplicar a nova localização ao título e descrição do anúncio!
                  </p>
                </div>
              </div>

              {/* Destinação do Disco (Venda vs Coleção Pessoal) Card */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4" id="workspace-destinacao-card">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                  <Heart className={`h-5 w-5 ${isPersonal ? 'text-rose-500 fill-rose-500 animate-pulse' : 'text-slate-400'}`} />
                  <h3 className="text-sm font-bold text-slate-800">Destinação do Acervo</h3>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Defina se este disco está sendo cadastrado para venda na loja ou se faz parte do seu <strong className="text-slate-700">acervo pessoal privado</strong>.
                </p>

                <div className="grid grid-cols-2 gap-3">
                  {/* Option 1: Venda */}
                  <button
                    type="button"
                    onClick={() => setIsPersonal(false)}
                    className={`flex flex-col items-center justify-center p-3.5 rounded-xl border text-center transition-all cursor-pointer ${
                      !isPersonal
                        ? 'border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600 text-indigo-950 font-bold'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold'
                    }`}
                  >
                    <ShoppingBag className={`h-5 w-5 mb-1.5 ${!isPersonal ? 'text-indigo-600' : 'text-slate-400'}`} />
                    <span className="text-xs">Estoque de Vendas</span>
                    <span className="text-[9px] text-slate-400 font-normal mt-0.5">Disponível na loja</span>
                  </button>

                  {/* Option 2: Coleção Pessoal */}
                  <button
                    type="button"
                    onClick={() => setIsPersonal(true)}
                    className={`flex flex-col items-center justify-center p-3.5 rounded-xl border text-center transition-all cursor-pointer ${
                      isPersonal
                        ? 'border-rose-500 bg-rose-50/40 ring-1 ring-rose-500 text-rose-950 font-bold'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold'
                    }`}
                  >
                    <Heart className={`h-5 w-5 mb-1.5 ${isPersonal ? 'text-rose-500 fill-rose-500' : 'text-slate-400'}`} />
                    <span className="text-xs">Coleção Pessoal</span>
                    <span className="text-[9px] text-slate-400 font-normal mt-0.5">Meu acervo privado</span>
                  </button>
                </div>

                {isPersonal && (
                  <div className="bg-rose-50/30 border border-rose-100 rounded-xl p-3 text-left">
                    <span className="text-[10px] font-bold text-rose-700 block mb-0.5">💝 Item de Coleção Pessoal</span>
                    <span className="text-[10px] text-rose-600 leading-normal block">
                      Este álbum será catalogado sob o status de coleção pessoal e os avisos de anúncios ou taxas da Shopee serão desativados.
                    </span>
                  </div>
                )}
              </div>

              {/* Sessão Garimpo & Oportunidades Card */}
              <div 
                className={`rounded-2xl border p-5 space-y-4 transition-all shadow-sm ${
                  isGarimpo
                    ? 'bg-gradient-to-br from-amber-50/90 via-orange-50/50 to-white border-amber-300 ring-1 ring-amber-400/30'
                    : 'bg-white border-slate-200 hover:border-amber-200'
                }`} 
                id="workspace-garimpo-card"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Flame className={`h-5 w-5 ${isGarimpo ? 'text-amber-600 fill-amber-500 animate-pulse' : 'text-slate-400'}`} />
                    <h3 className="text-sm font-bold text-slate-800">Sessão Garimpo & Oportunidades</h3>
                  </div>
                  {isGarimpo && (
                    <span className="px-2.5 py-0.5 bg-amber-600 text-white text-[10px] font-black rounded-md uppercase tracking-wider shadow-xs">
                      Ativo no Garimpo
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Marque esta opção para discos de <strong>menor valor de mercado</strong>, itens com <strong>avarias/detalhes físicos</strong> na mídia ou capa, ou pechinchas de oportunidade para colecionadores.
                </p>

                <label className="flex items-center gap-2.5 cursor-pointer select-none bg-slate-50 hover:bg-amber-50/60 p-3 rounded-xl border border-slate-200 transition-colors">
                  <input
                    type="checkbox"
                    checked={isGarimpo}
                    onChange={(e) => setIsGarimpo(e.target.checked)}
                    className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 border-slate-300 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-800">
                    Colocar este disco na Sessão Garimpo
                  </span>
                </label>

                {isGarimpo && (
                  <div className="space-y-2 pt-2 border-t border-amber-200/70">
                    <label className="text-xs font-bold text-amber-950 block">
                      Descreva o problema do disco e o porquê dele ter menor valor de mercado:
                    </label>
                    <textarea
                      rows={3}
                      value={garimpoDetails}
                      onChange={(e) => setGarimpoDetails(e.target.value)}
                      placeholder="Ex: Mídia com risco superficial na faixa 2 que gera leve estalo / Capa com desgaste nas bordas e fita adesiva antiga / Edição popular de menor valor de mercado para desapego..."
                      className="w-full text-xs text-amber-950 bg-white border border-amber-200 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl p-3 focus:outline-none transition-all placeholder-amber-400/70 font-medium"
                    />
                    <p className="text-[10px] text-amber-800/80 leading-relaxed font-medium">
                      💡 Esta justificativa é exibida com transparência no anúncio e no card do produto na loja para orientar o cliente.
                    </p>
                  </div>
                )}
              </div>

              {/* Disco Raro — Exclusivo da Loja Online Card */}
              <div 
                className={`rounded-2xl border p-5 space-y-4 transition-all shadow-sm ${
                  isOnlineExclusive
                    ? 'bg-gradient-to-br from-amber-50/90 via-yellow-50/50 to-white border-amber-300 ring-1 ring-yellow-400/40'
                    : 'bg-white border-slate-200 hover:border-amber-200'
                }`} 
                id="workspace-exclusive-card"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Star className={`h-5 w-5 ${isOnlineExclusive ? 'text-amber-500 fill-amber-400' : 'text-slate-400'}`} />
                    <h3 className="text-sm font-bold text-slate-800">⭐ Disco Raro — Exclusivo da Loja Online</h3>
                  </div>
                  {isOnlineExclusive && (
                    <span className="px-2.5 py-0.5 bg-amber-500 text-slate-950 text-[10px] font-black rounded-md uppercase tracking-wider shadow-xs">
                      Exclusivo do Site
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Marque para <strong>edições raras, primeiras prensagens ou itens de colecionador</strong> que serão vendidos exclusivamente pelo site (não disponibilizados no balcão ou marketplaces).
                </p>

                <label className="flex items-center gap-2.5 cursor-pointer select-none bg-slate-50 hover:bg-amber-50/60 p-3 rounded-xl border border-slate-200 transition-colors">
                  <input
                    type="checkbox"
                    checked={isOnlineExclusive}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsOnlineExclusive(checked);
                      if (checked) {
                        setActiveSalesChannels(['online_store']);
                      }
                    }}
                    className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 border-slate-300 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-800">
                    Vender exclusivamente pelo site (Loja Online)
                  </span>
                </label>

                {isOnlineExclusive && (
                  <div className="space-y-2 pt-2 border-t border-amber-200/70">
                    <label className="text-xs font-bold text-amber-950 block">
                      Detalhes da Raridade / Exclusividade (Exibido para o cliente na loja):
                    </label>
                    <textarea
                      rows={2}
                      value={onlineExclusiveDetails}
                      onChange={(e) => setOnlineExclusiveDetails(e.target.value)}
                      placeholder="Ex: Primeira prensagem original brasileira de 1972 com selo Odeon / Exemplar de colecionador impecável..."
                      className="w-full text-xs text-amber-950 bg-white border border-amber-200 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl p-3 focus:outline-none transition-all placeholder-amber-400/70 font-medium"
                    />
                    <p className="text-[10px] text-amber-800/80 leading-relaxed font-medium">
                      ⭐ O disco receberá a insígnia dourada de estrela na vitrine e banner explicativo no site.
                    </p>
                  </div>
                )}
              </div>

              {/* Particularidades Importantes do Álbum (Álbum Duplo, Box Set, Edição Especial, etc.) */}
              <div 
                className={`rounded-2xl border p-5 space-y-4 transition-all shadow-sm ${
                  isDoubleAlbum || isBoxSet || isSpecialEdition || isGatefold || specialEditionDetails
                    ? 'bg-gradient-to-br from-indigo-50/70 via-blue-50/40 to-white border-indigo-200 ring-1 ring-indigo-300/40'
                    : 'bg-white border-slate-200 hover:border-indigo-200'
                }`} 
                id="workspace-particularities-card"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-base">💿</span>
                    <h3 className="text-sm font-bold text-slate-800">Particularidades da Edição (Destaque na Capa/Foto)</h3>
                  </div>
                  {(isDoubleAlbum || isBoxSet || isSpecialEdition || isGatefold || specialEditionDetails) && (
                    <span className="px-2.5 py-0.5 bg-indigo-600 text-white text-[10px] font-black rounded-md uppercase tracking-wider shadow-xs">
                      Ativo na Capa
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Quando o álbum for duplo, box, tiver capa dupla (gatefold) ou edição especial, marque abaixo para <strong>indicar automaticamente na fotinho da capa</strong> na loja online e no catálogo.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none bg-slate-50 hover:bg-indigo-50/60 p-3 rounded-xl border border-slate-200 transition-colors">
                    <input
                      type="checkbox"
                      checked={isDoubleAlbum}
                      onChange={(e) => setIsDoubleAlbum(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                    />
                    <div>
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <span>💿💿</span> Álbum Duplo (2xLP / 2xCD)
                      </span>
                      <span className="text-[10px] text-slate-500 block">Indica "2 LPs / 2 CDs" na foto</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2.5 cursor-pointer select-none bg-slate-50 hover:bg-purple-50/60 p-3 rounded-xl border border-slate-200 transition-colors">
                    <input
                      type="checkbox"
                      checked={isBoxSet}
                      onChange={(e) => setIsBoxSet(e.target.checked)}
                      className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500 border-slate-300 cursor-pointer"
                    />
                    <div>
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <span>📦</span> Box Set / Caixa Especial
                      </span>
                      <span className="text-[10px] text-slate-500 block">Indica "Box Set" na foto</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2.5 cursor-pointer select-none bg-slate-50 hover:bg-amber-50/60 p-3 rounded-xl border border-slate-200 transition-colors">
                    <input
                      type="checkbox"
                      checked={isGatefold}
                      onChange={(e) => setIsGatefold(e.target.checked)}
                      className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 border-slate-300 cursor-pointer"
                    />
                    <div>
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <span>📖</span> Capa Dupla (Gatefold)
                      </span>
                      <span className="text-[10px] text-slate-500 block">Indica "Capa Dupla" na foto</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2.5 cursor-pointer select-none bg-slate-50 hover:bg-rose-50/60 p-3 rounded-xl border border-slate-200 transition-colors">
                    <input
                      type="checkbox"
                      checked={isSpecialEdition}
                      onChange={(e) => setIsSpecialEdition(e.target.checked)}
                      className="w-4 h-4 rounded text-rose-600 focus:ring-rose-500 border-slate-300 cursor-pointer"
                    />
                    <div>
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <span>✨</span> Edição Especial / Deluxe
                      </span>
                      <span className="text-[10px] text-slate-500 block">Indica "Ed. Especial" na foto</span>
                    </div>
                  </label>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-200/70">
                  <label className="text-xs font-bold text-slate-700 block">
                    Outro Destaque / Detalhe Importante da Tiragem:
                  </label>
                  <input
                    type="text"
                    value={specialEditionDetails}
                    onChange={(e) => setSpecialEditionDetails(e.target.value)}
                    placeholder="Ex: Vinil Colorido Azul Translúcido / Prensagem Japonesa com OBI / Acompanha Pôster e Encarte..."
                    className="w-full text-xs text-slate-800 bg-white border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 rounded-xl p-2.5 focus:outline-none transition-all placeholder-slate-400 font-medium"
                  />
                  <p className="text-[10px] text-slate-500">
                    💡 Se preenchido, um selo com essa informação aparecerá na foto do disco na vitrine e nos detalhes do produto.
                  </p>
                </div>
              </div>

              {/* Grading Condition Box */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                <SleeveMediaConditionSelector
                  condition={condition}
                  onChange={(updated) => setCondition(updated)}
                  formatName={release?.formats?.[0]?.name}
                />
              </div>

            </div>

            {/* RIGHT COLUMN: Pricing & Shopee Listing Output (7 cols on lg) */}
            <div className="lg:col-span-7 space-y-6">
              
              {/* Pricing Calculator component */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                <PricingCalculator
                  pricing={pricing}
                  onChange={(updated) => setPricing(updated)}
                  discogsLowestPriceUsd={release.lowestPriceUsd}
                />
                
                {/* Manual update action for description */}
                <div className="mt-4 pt-4 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={handleGenerateAd}
                    disabled={generatingAd}
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-lg shadow-indigo-100"
                  >
                    {generatingAd ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        Re-calculando...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-3.5 w-3.5" />
                        Atualizar Anúncio com Novas Configurações
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Combined Platform Output Ad Listing Display */}
              <AnimatePresence mode="popLayout">
                {(shopeeListing || mercadoLivreListing) ? (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5"
                    id="ad-output-panel"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-3 gap-3">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-5 w-5 text-amber-500 animate-pulse" />
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">Anúncio Pronto com IA</h3>
                          <p className="text-[10px] text-slate-400 font-medium">Textos formatados sob medida para o Valdir</p>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                        {/* Tab switcher */}
                        <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setActivePlatform('shopee')}
                            className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              activePlatform === 'shopee'
                                ? 'bg-orange-500 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Shopee
                          </button>
                          <button
                            type="button"
                            onClick={() => setActivePlatform('mercadolivre')}
                            className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              activePlatform === 'mercadolivre'
                                ? 'bg-yellow-500 text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Mercado Livre
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const existing = activeListingId ? savedListings.find(l => l.id === activeListingId) : undefined;
                            setQrModalListing({
                              id: activeListingId || undefined,
                              barcode: existing?.barcode || getCanonicalBarcode({ id: activeListingId || undefined }),
                              release,
                              condition,
                              pricing,
                              drawer
                            });
                            setQrModalOpen(true);
                          }}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer bg-slate-900 hover:bg-slate-800 text-white shadow-sm border border-slate-800"
                          title="Gerar e imprimir etiqueta com QR Code deste álbum"
                        >
                          <QrCode className="h-3.5 w-3.5 text-indigo-300" />
                          <span>QR Code</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const existing = activeListingId ? savedListings.find(l => l.id === activeListingId) : undefined;
                            setThermalPrintListing({
                              id: activeListingId || `temp_${Date.now()}`,
                              barcode: existing?.barcode || getCanonicalBarcode({ id: activeListingId || undefined }),
                              release,
                              condition,
                              pricing,
                              drawer,
                              salesChannels: activeSalesChannels
                            } as SavedListing);
                          }}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 shadow-xs"
                          title="Imprimir Etiqueta Térmica com QR Code (40x25 / 50x30 / 60x40 / 58mm / 80mm)"
                        >
                          <Printer className="h-3.5 w-3.5 text-amber-700" />
                          <span>Térmica</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const existing = activeListingId ? savedListings.find(l => l.id === activeListingId) : undefined;
                            setInstagramModalListing({
                              id: activeListingId || `temp_${Date.now()}`,
                              barcode: existing?.barcode || getCanonicalBarcode({ id: activeListingId || undefined }),
                              release,
                              condition,
                              pricing,
                              drawer,
                              customImages,
                              isDoubleAlbum,
                              isBoxSet,
                              isSpecialEdition,
                              isGatefold,
                              specialEditionDetails
                            });
                          }}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer bg-gradient-to-r from-fuchsia-600 via-pink-600 to-orange-500 hover:brightness-110 text-white shadow-sm active:scale-95"
                          title="Gerar anúncio completo para Instagram (legenda, hashtags, carrossel, Reels, Stories e arte PNG)"
                        >
                          <Instagram className="h-3.5 w-3.5" />
                          <span>Instagram</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePublishCurrentListingToMarketplaces(['mercadolivre', 'shopee'])}
                          disabled={isPublishingMarketplaces}
                          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer shadow-md bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-600 text-slate-950 active:scale-95 disabled:opacity-50"
                          title="Cadastrar e sincronizar anúncio automaticamente no Mercado Livre e na Shopee"
                        >
                          {isPublishingMarketplaces ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin text-slate-950" />
                              <span>Publicando nas APIs...</span>
                            </>
                          ) : (
                            <>
                              <Zap className="h-4 w-4 text-slate-950" />
                              <span>Publicar ML & Shopee</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={handleSaveListing}
                          disabled={isSavingListing}
                          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md ${
                            isSavedSuccess
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white ring-2 ring-emerald-300 shadow-emerald-200 scale-105'
                              : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-100'
                          }`}
                          title="Salvar Rascunho no Histórico Local e Nuvem"
                        >
                          {isSavingListing ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin text-white" />
                              <span>Salvando...</span>
                            </>
                          ) : isSavedSuccess ? (
                            <>
                              <CheckCircle className="h-4 w-4 text-white animate-bounce" />
                              <span>Salvo com Sucesso! ✓</span>
                            </>
                          ) : (
                            <>
                              <Save className="h-4 w-4" />
                              <span>{activeListingId ? 'Atualizar Anúncio' : 'Salvar Anúncio'}</span>
                            </>
                          )}
                        </button>

                        {/* Botão Extrair Novo - Próximo disco após salvar */}
                        <button
                          type="button"
                          onClick={handleStartNewExtraction}
                          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer shadow-md active:scale-95 ${
                            isSavedSuccess
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 ring-2 ring-amber-300 shadow-amber-200 animate-pulse'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                          }`}
                          title="Limpar o disco atual e extrair um novo"
                        >
                          <Plus className="h-4 w-4" />
                          <span>Extrair Novo</span>
                        </button>
                      </div>
                    </div>

                    {/* Banner com atalho de Extrair Novo após salvar o disco */}
                    {isSavedSuccess && (
                      <div className="bg-emerald-50 border-2 border-emerald-400/80 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
                        <div className="flex items-center gap-3 w-full sm:w-auto">
                          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                            <CheckCircle className="h-6 w-6" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-black text-emerald-950">Anúncio Salvo com Sucesso!</h4>
                              <span className="text-[10px] font-extrabold bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-full">Pronto para o próximo</span>
                            </div>
                            <p className="text-xs text-emerald-800 font-medium truncate">
                              <strong>{release.artist} - {release.title}</strong> foi gravado no acervo.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0">
                          <button
                            type="button"
                            onClick={handleStartNewExtraction}
                            className="w-full sm:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs rounded-xl transition-all shadow-md shadow-emerald-200 flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Plus className="h-4 w-4" />
                            <span>Extrair Novo Disco</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Sales Channels Multi-Select Selector */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2">
                        <Tag className="h-4 w-4 text-indigo-600 shrink-0" />
                        <div>
                          <span className="text-xs font-black text-slate-800 uppercase tracking-wider block">Canais de Venda Ativos:</span>
                          <span className="text-[10px] text-slate-500">Marque onde este produto está anunciado / disponível</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(['physical_store', 'online_store', 'shopee', 'mercadolivre'] as SalesChannel[]).map(ch => {
                          const meta = getSalesChannelMeta(ch);
                          const isSelected = activeSalesChannels.includes(ch);
                          const channelIcon = ch === 'physical_store' ? '🏬' : ch === 'online_store' ? '🌐' : ch === 'shopee' ? '🛍️' : '💛';
                          return (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => {
                                if (isSelected) {
                                  setActiveSalesChannels(prev => prev.length > 1 ? prev.filter(c => c !== ch) : prev);
                                } else {
                                  setActiveSalesChannels(prev => [...prev, ch]);
                                }
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border flex items-center gap-1 cursor-pointer ${
                                isSelected
                                  ? `${meta.badgeColor} shadow-xs ring-1 ring-indigo-300 font-black`
                                  : 'bg-white text-slate-400 border-slate-200 opacity-60 hover:opacity-90'
                              }`}
                            >
                              <span>{channelIcon}</span>
                              <span>{meta.name}</span>
                              {isSelected && <Check className="h-3 w-3 ml-0.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Professional Description & Listing Editor with Snippets & Templates */}
                    <DiscDescriptionEditor
                      release={release}
                      condition={condition}
                      pricing={pricing}
                      drawer={drawer}
                      onDrawerChange={handleDrawerChange}
                      shopeeListing={shopeeListing}
                      mercadoLivreListing={mercadoLivreListing}
                      activePlatform={activePlatform}
                      onPlatformChange={setActivePlatform}
                      onChangeShopeeTitle={(title) => {
                        if (shopeeListing) {
                          setShopeeListing({ ...shopeeListing, title });
                        }
                      }}
                      onChangeMlTitle={(title) => {
                        if (mercadoLivreListing) {
                          setMercadoLivreListing({ ...mercadoLivreListing, title });
                        }
                      }}
                      onChangeShopeeDescription={(desc) => {
                        if (shopeeListing) {
                          setShopeeListing({ ...shopeeListing, description: desc });
                        }
                      }}
                      onChangeMlDescription={(desc) => {
                        if (mercadoLivreListing) {
                          setMercadoLivreListing({ ...mercadoLivreListing, description: desc });
                        }
                      }}
                      onRegenerateAi={handleGenerateAd}
                      isGeneratingAi={generatingAd}
                      onPublishMarketplace={handlePublishCurrentListingToMarketplaces}
                      isPublishingMarketplace={isPublishingMarketplaces}
                      publishSuccessMessage={publishMarketplaceSuccess}
                    />

                    {/* Bottom Guide Info */}
                    <div className="flex gap-2.5 p-4 bg-slate-50 rounded-xl border border-slate-200/80 text-[11px] text-slate-700 leading-relaxed">
                      <Info className="h-4.5 w-4.5 text-indigo-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold text-slate-900">Dica de Publicação Rápida:</p>
                        <ul className="list-disc pl-4 space-y-1 mt-1 text-slate-600 font-medium">
                          <li>Use os botões de <strong>Tags Rápidas</strong> acima para inserir informações padronizadas no anúncio sem precisar digitar.</li>
                          <li>Clique em <strong>Salvar Anúncio</strong> no topo para arquivar este produto e gerar seu QR Code e etiqueta térmica.</li>
                          <li>Você pode alternar entre <strong>Shopee</strong> e <strong>Mercado Livre</strong> com 1 clique.</li>
                        </ul>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <div className="p-8 text-center bg-slate-50 border border-slate-200 border-dashed rounded-2xl flex flex-col items-center justify-center">
                    <Sparkles className="h-10 w-10 text-slate-300 animate-pulse mb-3" />
                    <p className="text-xs text-slate-500 max-w-[280px] leading-relaxed">
                      Calcule as condições do vinil e os preços acima, em seguida clique em atualizar para carregar a IA e construir os anúncios sob medida.
                    </p>
                  </div>
                )}
              </AnimatePresence>

            </div>

          </div>
        ) : (
          /* Empty Workspace Welcome Screen */
          <div className="py-12 bg-white border border-slate-200 shadow-sm rounded-3xl text-center max-w-2xl mx-auto space-y-5" id="empty-workspace-state">
            <div className="h-14 w-14 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-center mx-auto shadow-sm">
              <Disc className="h-8 w-8 text-indigo-600" />
            </div>
            <div className="space-y-1.5 px-4">
              <h2 className="text-lg font-bold text-slate-800">Painel do Valdir Discos</h2>
              <p className="text-xs text-slate-500 max-w-[420px] mx-auto leading-relaxed">
                Insira um link do Discogs ou faça uma busca direta no topo para começar. Nós faremos a varredura completa do álbum e montaremos a calculadora de preços e o anúncio.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-md mx-auto pt-4 px-4 text-left">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/50 shadow-sm space-y-1">
                <span className="text-[10px] font-bold text-indigo-600 uppercase">1. Extrair</span>
                <p className="text-[10px] text-slate-500 leading-normal">Coleta automática de faixas, gravadora e ano diretamente da fonte.</p>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/50 shadow-sm space-y-1">
                <span className="text-[10px] font-bold text-emerald-600 uppercase">2. Calcular</span>
                <p className="text-[10px] text-slate-500 leading-normal">Reverse-engineering de taxas e comissões da Shopee.</p>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/50 shadow-sm space-y-1">
                <span className="text-[10px] font-bold text-amber-600 uppercase">3. Vender</span>
                <p className="text-[10px] text-slate-500 leading-normal">Textos otimizados com hashtags copiáveis em um único clique.</p>
              </div>
            </div>
          </div>
        )}
          </>
        ) : mainTab === 'catalog' ? (
          <OrganizedCatalog
            listings={savedListings}
            onSelect={handleSelectListing}
            onDelete={(id) => requestGuardedAction(permissions.canDeleteListings, () => handleDeleteListing(id), 'Excluir disco permanentemente do acervo')}
            onUpdate={handleUpdateListing}
            onSwitchToEditor={() => setMainTab('announce')}
            customers={customers}
            onAddCustomer={handleAddCustomer}
          />
        ) : mainTab === 'playlists' ? (
          <DjPlaylists
            playlists={playlists}
            listings={savedListings}
            onSavePlaylists={handleSavePlaylists}
          />
        ) : (
          <CustomersManager
            customers={customers}
            listings={savedListings}
            onAddCustomer={handleAddCustomer}
            onDeleteCustomer={async (id) => {
              requestGuardedAction(
                permissions.canManageCustomers && permissions.canDeleteListings,
                () => { void handleDeleteCustomer(id); },
                'Excluir cliente da base'
              );
            }}
            onUpdateListing={handleUpdateListing}
          />
        )}
        </Suspense>

        {/* Global Floating Save Confirmation Toast */}
        <AnimatePresence>
          {saveToast && (
            <motion.div
              initial={{ opacity: 0, y: 50, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.9 }}
              className="fixed bottom-6 right-6 z-50 bg-slate-950 text-white p-4 rounded-2xl shadow-2xl border border-slate-700/80 flex items-start gap-3.5 max-w-sm"
            >
              <div className="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-xl shrink-0 mt-0.5 border border-emerald-500/30">
                <CheckCircle className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-bold text-sm text-emerald-400">{saveToast.message}</h4>
                  <button 
                    onClick={() => setSaveToast(null)}
                    className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-xs text-slate-200 truncate font-semibold">{saveToast.title}</p>
                <p className="text-[11px] text-slate-400">Gravado no Histórico e na Nuvem (Firebase).</p>
                <div className="pt-2 flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setSaveToast(null);
                      handleStartNewExtraction();
                    }}
                    className="text-xs font-black bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-sm active:scale-95"
                    title="Limpar e extrair um novo disco"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Extrair Novo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = savedListings.find(l => l.id === saveToast.id) || {
                        id: saveToast.id,
                        barcode: getCanonicalBarcode({ id: saveToast.id }),
                        release,
                        condition,
                        pricing,
                        drawer,
                        salesChannels: activeSalesChannels
                      };
                      setThermalPrintListing(target as SavedListing);
                      setSaveToast(null);
                    }}
                    className="text-xs font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimir Etiqueta QR
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = savedListings.find(l => l.id === saveToast.id) || {
                        id: saveToast.id,
                        barcode: getCanonicalBarcode({ id: saveToast.id }),
                        release,
                        condition,
                        pricing,
                        drawer
                      };
                      setQrModalListing(target);
                      setQrModalOpen(true);
                      setSaveToast(null);
                    }}
                    className="text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                  >
                    <QrCode className="h-3.5 w-3.5 text-indigo-400" />
                    QR Code
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = savedListings.find(l => l.id === saveToast.id) || {
                        id: saveToast.id,
                        barcode: getCanonicalBarcode({ id: saveToast.id }),
                        release,
                        condition,
                        pricing,
                        drawer,
                        customImages,
                        isDoubleAlbum,
                        isBoxSet,
                        isSpecialEdition,
                        isGatefold,
                        specialEditionDetails
                      };
                      setInstagramModalListing(target);
                      setSaveToast(null);
                    }}
                    className="text-xs font-bold bg-gradient-to-r from-fuchsia-600 via-pink-600 to-orange-500 hover:brightness-110 text-white px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                  >
                    <Instagram className="h-3.5 w-3.5" />
                    Instagram
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMainTab('catalog');
                      setSaveToast(null);
                    }}
                    className="text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                  >
                    Ver no Catálogo <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <Suspense fallback={null}>
          {qrModalOpen && (
            <DiscQRCodeModal
              isOpen={qrModalOpen}
              onClose={() => setQrModalOpen(false)}
              listing={qrModalListing}
              onSaveLabel={handleSaveLabel}
            />
          )}

          {!!thermalPrintListing && (
            <ThermalPrintModal
              isOpen={!!thermalPrintListing}
              onClose={() => setThermalPrintListing(null)}
              listing={thermalPrintListing}
              onSaveLabel={handleSaveLabel}
            />
          )}

          {!!instagramModalListing && (
            <InstagramAdModal
              isOpen={!!instagramModalListing}
              onClose={() => setInstagramModalListing(null)}
              listing={instagramModalListing}
            />
          )}

          {isScannerOpen && (
            <BarcodeQrScannerModal
              isOpen={isScannerOpen}
              onClose={() => {
                setIsScannerOpen(false);
                setInitialScannerCode(undefined);
              }}
              listings={savedListings}
              initialCode={initialScannerCode}
              onSelectListing={(item) => {
                handleSelectListing(item);
                setMainTab('announce');
              }}
              onUpdateListing={handleUpdateListing}
              customers={customers}
              cartItems={cartItems}
              onAddToCart={handleAddToCart}
              onOpenCart={() => setIsCartOpen(true)}
            />
          )}

          {isCartOpen && (
            <PosCartDrawer
              isOpen={isCartOpen}
              onClose={() => setIsCartOpen(false)}
              cartItems={cartItems}
              onRemoveItem={handleRemoveFromCart}
              onUpdateDiscount={handleUpdateCartDiscount}
              onClearCart={handleClearCart}
              onCompleteSale={handleCompleteSale}
              customers={customers}
              onOpenScanner={() => {
                setIsCartOpen(false);
                setIsScannerOpen(true);
              }}
            />
          )}

          {isLogoUploadModalOpen && (
            <LogoUploadModal
              isOpen={isLogoUploadModalOpen}
              onClose={() => setIsLogoUploadModalOpen(false)}
            />
          )}

          {isAccessModalOpen && (
            <UserAccessManagerModal
              isOpen={isAccessModalOpen}
              onClose={() => setIsAccessModalOpen(false)}
            />
          )}
        </Suspense>

        {/* Admin PIN Override Modal for Restricted Operations */}
        <AdminPinOverrideModal
          isOpen={pinOverrideModal.isOpen}
          onClose={() => setPinOverrideModal(prev => ({ ...prev, isOpen: false }))}
          onSuccess={pinOverrideModal.onSuccess}
          actionTitle={pinOverrideModal.title}
          requiredRole={pinOverrideModal.requiredRole}
        />

        {/* Intranet Staff Login Modal */}
        <IntranetAuthModal
          isOpen={isIntranetAuthModalOpen}
          onClose={() => setIsIntranetAuthModalOpen(false)}
          onSuccess={() => {
            setIsIntranetAuthModalOpen(false);
            setAppMode('intranet');
          }}
        />

      </div>
    </div>
  );
}
