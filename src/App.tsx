import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { KeyPass, CreateKeyPassRequest, UpdateKeyPassRequest, ToastMessage } from './types';
import {
  searchKeyPassEntries,
  createKeyPassEntry,
  updateKeyPassEntry,
  deleteKeyPassEntry,
  getApiBaseUrl,
  ApiError,
} from './api/client';
import { decryptKeyPassField, isRsaEncrypted } from './crypto/keypassCrypto';
import {
  loadPersistedPrivateKey,
  savePersistedPrivateKey,
  clearPersistedPrivateKey,
} from './crypto/vaultKeyStore';
import {
  SearchTermStat,
  loadSearchHistory,
  recordSearchTerm,
  removeSearchTerm,
  clearSearchHistory,
  getTopSearchTerms,
  MAX_DISPLAYED_TOP_TERMS,
} from './utils/searchHistory';
import { Header } from './components/Header';
import { SearchBar } from './components/SearchBar';
import { ResultsView } from './components/ResultsView';
import { AddKeyPassModal } from './components/AddKeyPassModal';
import { EditKeyPassModal } from './components/EditKeyPassModal';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { SettingsModal, SettingsTab } from './components/SettingsModal';
import { ToastContainer } from './components/ToastContainer';
import {
  ShieldAlert,
  SearchX,
  KeyRound,
  AlertTriangle,
  Server,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';

const STORAGE_KEY_TOKEN = 'keypass_access_token';
const STORAGE_KEY_EXPIRES = 'keypass_token_expires_at';
const STORAGE_KEY_BASE_URL = 'keypass_base_url';

export default function App() {
  // Persisted Authentication and Config State from local storage
  const [token, setTokenState] = useState<string>(() => {
    try {
      const savedToken = localStorage.getItem(STORAGE_KEY_TOKEN);
      const expiresAt = localStorage.getItem(STORAGE_KEY_EXPIRES);
      if (savedToken && expiresAt) {
        if (Date.now() >= Number(expiresAt)) {
          localStorage.removeItem(STORAGE_KEY_TOKEN);
          localStorage.removeItem(STORAGE_KEY_EXPIRES);
          return '';
        }
      }
      return savedToken || '';
    } catch {
      return '';
    }
  });

  const [isTokenExpired, setIsTokenExpired] = useState<boolean>(() => {
    try {
      const savedToken = localStorage.getItem(STORAGE_KEY_TOKEN);
      const expiresAt = localStorage.getItem(STORAGE_KEY_EXPIRES);
      if (savedToken && expiresAt && Date.now() >= Number(expiresAt)) {
        return true;
      }
    } catch {
      // Ignore storage errors
    }
    return false;
  });

  const [baseUrl, setBaseUrlState] = useState<string>(() => {
    try {
      const savedUrl = localStorage.getItem(STORAGE_KEY_BASE_URL);
      return savedUrl || getApiBaseUrl();
    } catch {
      return getApiBaseUrl();
    }
  });

  // Non-extractable WebCrypto RSA Private Key (persisted in IndexedDB until locked)
  const [privateKey, setPrivateKey] = useState<CryptoKey | null>(null);
  const vaultKeyMutationVersionRef = useRef<number>(0);

  // Search State & Most Used Search Terms
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState<string>('');
  const [top, setTop] = useState<number>(5);
  const [items, setItems] = useState<KeyPass[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchHistory, setSearchHistory] = useState<SearchTermStat[]>(() =>
    loadSearchHistory()
  );

  const topSearchTerms = useMemo(
    () => getTopSearchTerms(searchHistory, MAX_DISPLAYED_TOP_TERMS),
    [searchHistory]
  );

  // Security: Memory-only revealed/decrypted per-row state (cleared on refresh/delete/lock/sign-out)
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [decryptedPasswords, setDecryptedPasswords] = useState<Record<string, string>>({});
  const [decryptedNotes, setDecryptedNotes] = useState<Record<string, string>>({});
  const [decryptingPasswordIds, setDecryptingPasswordIds] = useState<Set<string>>(new Set());
  const [decryptingNoteIds, setDecryptingNoteIds] = useState<Set<string>>(new Set());

  // Modals & Dialog State
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('bearer');
  const [isAddOpen, setIsAddOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<KeyPass | null>(null);
  const [deletingItem, setDeletingItem] = useState<KeyPass | null>(null);

  // Operation loading states
  const [addLoading, setAddLoading] = useState<boolean>(false);
  const [editLoading, setEditLoading] = useState<boolean>(false);
  const [deleteLoading, setDeleteLoading] = useState<boolean>(false);

  // Toast Notification State
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearDecryptedSecrets = useCallback(() => {
    setRevealedIds(new Set());
    setDecryptedPasswords({});
    setDecryptedNotes({});
    setDecryptingPasswordIds(new Set());
    setDecryptingNoteIds(new Set());
  }, []);

  const openSettings = useCallback((tab: SettingsTab = 'bearer') => {
    setSettingsTab(tab);
    setIsSettingsOpen(true);
  }, []);

  // Restore persisted non-extractable CryptoKey on app load
  useEffect(() => {
    let cancelled = false;
    const loadVersion = vaultKeyMutationVersionRef.current;

    loadPersistedPrivateKey().then((storedKey) => {
      if (
        !cancelled &&
        storedKey &&
        vaultKeyMutationVersionRef.current === loadVersion
      ) {
        setPrivateKey(storedKey);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Vault Unlock / Lock Handlers (non-extractable CryptoKey persisted in IndexedDB until locked)
  const handleUnlockVault = useCallback(
    (key: CryptoKey) => {
      vaultKeyMutationVersionRef.current += 1;
      clearDecryptedSecrets();
      setPrivateKey(key);
      savePersistedPrivateKey(key).catch(() => {
        addToast(
          'Vault unlocked for this session, but browser storage blocked persisting the key.',
          'info'
        );
      });
    },
    [clearDecryptedSecrets, addToast]
  );

  const handleLockVault = useCallback(() => {
    vaultKeyMutationVersionRef.current += 1;
    setPrivateKey(null);
    clearDecryptedSecrets();
    void clearPersistedPrivateKey();
    addToast('Vault locked. Private key and revealed secrets cleared.', 'info');
  }, [clearDecryptedSecrets, addToast]);

  // Local Storage Save and Clear Helpers
  const saveToken = useCallback((newToken: string, expiresInSeconds?: number) => {
    setTokenState(newToken);
    setIsTokenExpired(false);
    try {
      if (newToken) {
        localStorage.setItem(STORAGE_KEY_TOKEN, newToken);
        if (expiresInSeconds && expiresInSeconds > 0) {
          const expiresAt = Date.now() + expiresInSeconds * 1000;
          localStorage.setItem(STORAGE_KEY_EXPIRES, String(expiresAt));
        } else {
          localStorage.removeItem(STORAGE_KEY_EXPIRES);
        }
      } else {
        localStorage.removeItem(STORAGE_KEY_TOKEN);
        localStorage.removeItem(STORAGE_KEY_EXPIRES);
      }
    } catch {
      // Ignore
    }
  }, []);

  const saveBaseUrl = useCallback((newUrl: string) => {
    setBaseUrlState(newUrl);
    try {
      if (newUrl) {
        localStorage.setItem(STORAGE_KEY_BASE_URL, newUrl);
      } else {
        localStorage.removeItem(STORAGE_KEY_BASE_URL);
      }
    } catch {
      // Ignore
    }
  }, []);

  const handleClearToken = useCallback(() => {
    setTokenState('');
    setIsTokenExpired(false);
    try {
      localStorage.removeItem(STORAGE_KEY_TOKEN);
      localStorage.removeItem(STORAGE_KEY_EXPIRES);
    } catch {
      // Ignore
    }
    clearDecryptedSecrets();
    setItems([]);
    setHasSearched(false);
    setSearchError(null);
  }, [clearDecryptedSecrets]);

  // Check token expiry periodically and on window focus
  useEffect(() => {
    if (!token) return;

    const checkExpiry = () => {
      try {
        const expiresAt = localStorage.getItem(STORAGE_KEY_EXPIRES);
        if (expiresAt && Date.now() >= Number(expiresAt)) {
          handleClearToken();
          setIsTokenExpired(true);
          addToast('Authorization token has expired. Please re-connect.', 'error');
        }
      } catch {
        // Ignore
      }
    };

    const interval = setInterval(checkExpiry, 5000);
    window.addEventListener('focus', checkExpiry);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', checkExpiry);
    };
  }, [token, handleClearToken, addToast]);

  // Auto-focus search input on initial app mount
  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  // Global Keyboard Shortcuts (Cmd+K / Ctrl+K to focus search bar)
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      if (isCmdOrCtrl && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (searchInputRef.current) {
          searchInputRef.current.focus();
          searchInputRef.current.select();
        }
      }
    };
    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, []);

  // Lazy Per-Row Password Reveal Handler
  const handleToggleRevealPassword = async (item: KeyPass) => {
    if (revealedIds.has(item.id)) {
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      setDecryptedPasswords((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      return;
    }

    if (!item.password || item.password === '[unavailable]') {
      return;
    }

    if (isRsaEncrypted(item.password)) {
      if (!privateKey) {
        addToast('Vault is locked. Load your RSA private key in Settings to reveal passwords.', 'info');
        openSettings('privateKey');
        return;
      }

      setDecryptingPasswordIds((prev) => new Set(prev).add(item.id));
      try {
        const plaintext = await decryptKeyPassField(
          item.password,
          privateKey,
          item.id,
          'password'
        );
        setDecryptedPasswords((prev) => ({ ...prev, [item.id]: plaintext }));
        setRevealedIds((prev) => new Set(prev).add(item.id));
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Failed to decrypt password.';
        addToast(msg, 'error');
      } finally {
        setDecryptingPasswordIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    } else {
      // Plaintext fallback (non-encrypted legacy field)
      setDecryptedPasswords((prev) => ({ ...prev, [item.id]: item.password }));
      setRevealedIds((prev) => new Set(prev).add(item.id));
    }
  };

  // Decrypt password on demand for clipboard copy without revealing it in UI
  const handleResolvePasswordForCopy = async (item: KeyPass): Promise<string | null> => {
    if (!item.password || item.password === '[unavailable]') {
      addToast('Password is unavailable for this entry.', 'error');
      return null;
    }

    if (decryptedPasswords[item.id] !== undefined) {
      return decryptedPasswords[item.id];
    }

    if (isRsaEncrypted(item.password)) {
      if (!privateKey) {
        addToast('Vault is locked. Load your RSA private key in Settings to copy passwords.', 'info');
        openSettings('privateKey');
        return null;
      }

      try {
        return await decryptKeyPassField(
          item.password,
          privateKey,
          item.id,
          'password'
        );
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Failed to decrypt password.';
        addToast(msg, 'error');
        return null;
      }
    }

    return item.password;
  };

  // Lazy Per-Row Notes Reveal Handler
  const handleRevealNotes = async (item: KeyPass): Promise<string | null> => {
    if (!item.notes) {
      return '';
    }

    if (decryptedNotes[item.id] !== undefined) {
      return decryptedNotes[item.id];
    }

    if (isRsaEncrypted(item.notes)) {
      if (!privateKey) {
        addToast('Vault is locked. Load your RSA private key in Settings to reveal encrypted notes.', 'info');
        openSettings('privateKey');
        return null;
      }

      setDecryptingNoteIds((prev) => new Set(prev).add(item.id));
      try {
        const plaintext = await decryptKeyPassField(
          item.notes,
          privateKey,
          item.id,
          'notes'
        );
        setDecryptedNotes((prev) => ({ ...prev, [item.id]: plaintext }));
        return plaintext;
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Failed to decrypt notes.';
        addToast(msg, 'error');
        return null;
      } finally {
        setDecryptingNoteIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    }

    // Plaintext fallback (non-encrypted legacy field)
    setDecryptedNotes((prev) => ({ ...prev, [item.id]: item.notes }));
    return item.notes;
  };

  // Search Action
  const handleSearch = async (
    overrideQuery?: string,
    overrideTop?: number,
    options?: { skipRecordHistory?: boolean }
  ) => {
    const q = overrideQuery !== undefined ? overrideQuery : query;
    const limit = overrideTop !== undefined ? overrideTop : top;

    if (!q.trim()) {
      addToast('Please enter a search query.', 'info');
      return;
    }

    if (!token) {
      setSearchError('Authorization token required to search entries.');
      openSettings('bearer');
      return;
    }

    setLoading(true);
    setSearchError(null);
    clearDecryptedSecrets(); // Security: Clear revealed passwords & notes on search refresh

    try {
      const results = await searchKeyPassEntries(q, limit, token, baseUrl);
      setItems(results);
      setHasSearched(true);
      if (!options?.skipRecordHistory) {
        setSearchHistory((prev) => recordSearchTerm(prev, q));
      }
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          handleClearToken();
          setIsTokenExpired(true);
          setSearchError('Authorization token is invalid or has expired. Please re-connect.');
          addToast('Authorization token is invalid or expired. Please re-connect.', 'error');
        } else {
          setSearchError(err.message);
          addToast(err.message, 'error');
        }
      } else if (err instanceof Error) {
        setSearchError(err.message);
        addToast(err.message, 'error');
      } else {
        setSearchError('An unknown error occurred while searching.');
        addToast('An unknown error occurred while searching.', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSelectSearchTerm = (term: string) => {
    setQuery(term);
    void handleSearch(term, top);
  };

  const handleRemoveSearchTerm = (normalized: string) => {
    setSearchHistory((prev) => removeSearchTerm(prev, normalized));
  };

  const handleClearSearchHistory = () => {
    setSearchHistory(clearSearchHistory());
    addToast('Cleared saved search terms.', 'info');
  };

  const handleClearSearch = () => {
    setQuery('');
    setItems([]);
    setHasSearched(false);
    setSearchError(null);
    clearDecryptedSecrets();
  };

  // Create KeyPass Action
  const handleCreateSubmit = async (data: CreateKeyPassRequest) => {
    if (!token) {
      addToast('Authorization token required.', 'error');
      openSettings('bearer');
      return;
    }

    setAddLoading(true);

    try {
      const created = await createKeyPassEntry(data, token, baseUrl);
      addToast(`Created KeyPass entry for "${created.title}"`, 'success');
      clearDecryptedSecrets();

      // Prepend to current list or refresh search
      if (query.trim()) {
        await handleSearch(query, top, { skipRecordHistory: true });
      } else {
        setItems((prev) => [created, ...prev]);
        setHasSearched(true);
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        handleClearToken();
        setIsTokenExpired(true);
        addToast('Authorization token is invalid or expired. Please re-connect.', 'error');
        openSettings('bearer');
      } else {
        const msg = err instanceof Error ? err.message : 'Failed to create entry.';
        addToast(msg, 'error');
      }
      throw err;
    } finally {
      setAddLoading(false);
    }
  };

  // Edit KeyPass Action
  const handleEditSubmit = async (id: string, data: UpdateKeyPassRequest) => {
    if (!token) {
      addToast('Authorization token required.', 'error');
      openSettings('bearer');
      return;
    }

    setEditLoading(true);

    try {
      const updated = await updateKeyPassEntry(id, data, token, baseUrl);
      addToast(`Updated KeyPass entry for "${updated.title}"`, 'success');

      // Update in local results list
      setItems((prev) => prev.map((item) => (item.id === id ? updated : item)));

      // Security: Clear revealed password and decrypted notes for this item
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setDecryptedPasswords((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setDecryptedNotes((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        handleClearToken();
        setIsTokenExpired(true);
        addToast('Authorization token is invalid or expired. Please re-connect.', 'error');
        openSettings('bearer');
      } else {
        const msg = err instanceof Error ? err.message : 'Failed to update entry.';
        addToast(msg, 'error');
      }
      throw err;
    } finally {
      setEditLoading(false);
    }
  };

  // Delete KeyPass Action
  const handleDeleteConfirm = async (id: string) => {
    if (!token) {
      addToast('Authorization token required.', 'error');
      openSettings('bearer');
      return;
    }

    setDeleteLoading(true);

    try {
      await deleteKeyPassEntry(id, token, baseUrl);
      const title = deletingItem?.title || 'Entry';
      addToast(`Deleted KeyPass entry for "${title}"`, 'success');

      // HTTP 204 Success: Remove item immediately from search results
      setItems((prev) => prev.filter((item) => item.id !== id));

      // Security: Clear all revealed passwords and decrypted notes on delete
      clearDecryptedSecrets();

      setDeletingItem(null);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        handleClearToken();
        setIsTokenExpired(true);
        addToast('Authorization token is invalid or expired. Please re-connect.', 'error');
        openSettings('bearer');
      } else {
        const msg = err instanceof Error ? err.message : 'Failed to delete entry.';
        addToast(msg, 'error');
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const isVaultUnlocked = Boolean(privateKey);

  return (
    <div className="min-h-screen app-surface-bg text-slate-900 flex flex-col font-sans antialiased selection:bg-indigo-600 selection:text-white">
      {/* Header */}
      <Header
        isAuthenticated={Boolean(token)}
        isVaultUnlocked={isVaultUnlocked}
        onOpenSettings={() => openSettings('bearer')}
        onOpenVaultSettings={() => openSettings('privateKey')}
        onLockVault={handleLockVault}
        onOpenAddModal={() => {
          if (!token) {
            addToast('Please configure a Bearer token first.', 'info');
            openSettings('bearer');
          } else {
            setIsAddOpen(true);
          }
        }}
      />

      {/* Main Content Area */}
      <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 xl:px-10 py-6 sm:py-8 space-y-6">
        {/* Search & Most Used Terms Command Card */}
        <SearchBar
          inputRef={searchInputRef}
          query={query}
          top={top}
          loading={loading}
          topTerms={topSearchTerms}
          onQueryChange={setQuery}
          onTopChange={(newTop) => {
            setTop(newTop);
            if (query.trim() && token) {
              void handleSearch(query, newTop, { skipRecordHistory: true });
            }
          }}
          onSearch={() => void handleSearch()}
          onClear={handleClearSearch}
          onSelectTerm={handleSelectSearchTerm}
          onRemoveTerm={handleRemoveSearchTerm}
          onClearHistory={handleClearSearchHistory}
        />

        {/* Unauthenticated / Prompt State */}
        {!token && (
          <div
            id="auth-prompt-card"
            className="bg-white border border-slate-200/80 rounded-2xl p-8 text-center max-w-lg mx-auto space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]"
          >
            <div
              className={`w-12 h-12 rounded-2xl border flex items-center justify-center mx-auto ${
                isTokenExpired
                  ? 'bg-amber-50 border-amber-200 text-amber-600'
                  : 'bg-indigo-50 border-indigo-100 text-indigo-600'
              }`}
            >
              {isTokenExpired ? (
                <ShieldAlert className="w-6 h-6" />
              ) : (
                <KeyRound className="w-6 h-6" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isTokenExpired
                  ? 'Authorization Token Expired or Invalid'
                  : 'Connect to Your KeyPass Vault'}
              </h2>
              <p className="text-sm text-slate-500 mt-1.5 max-w-sm mx-auto leading-relaxed">
                {isTokenExpired
                  ? 'Your session access token has expired or is no longer valid. Re-connect in Settings to continue.'
                  : 'Configure a Bearer token or request one via Client Credentials in Settings to start searching.'}
              </p>
            </div>
            <div className="pt-1 flex justify-center">
              <button
                type="button"
                id="btn-open-settings-prompt"
                onClick={() => openSettings('bearer')}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition-all shadow-sm shadow-indigo-600/20 cursor-pointer"
              >
                <Server className="w-4 h-4" />
                <span>Configure Token & Settings</span>
              </button>
            </div>
          </div>
        )}

        {/* Error State Banner */}
        {token && searchError && (
          <div
            id="search-error-banner"
            className="p-4 rounded-2xl bg-rose-50/90 border border-rose-200 text-rose-900 flex items-start gap-3 shadow-xs"
          >
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1 text-sm">
              <p className="font-semibold text-rose-900">API Error Encountered</p>
              <p className="mt-0.5 text-rose-700">{searchError}</p>
            </div>
            <button
              type="button"
              id="btn-retry-search"
              onClick={() => void handleSearch()}
              className="px-3 py-1.5 bg-white hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-semibold border border-rose-200 transition-colors shadow-2xs cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {token && loading && (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="flex items-center gap-4 py-2 animate-pulse"
              >
                <div className="w-9 h-9 rounded-xl bg-slate-200/80 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 bg-slate-200/80 rounded w-1/4" />
                  <div className="h-2.5 bg-slate-100 rounded w-1/6" />
                </div>
                <div className="hidden sm:block h-7 bg-slate-100 rounded-lg w-32" />
                <div className="hidden md:block h-7 bg-slate-100 rounded-lg w-40" />
              </div>
            ))}
          </div>
        )}

        {/* Initial Empty Search State */}
        {token && !loading && !hasSearched && !searchError && (
          <div
            id="initial-empty-state"
            className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center max-w-md mx-auto space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]"
          >
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 mx-auto">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              Semantic Vault Search
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Type a service, username, or concept above—or click one of your most used search terms—to retrieve matching entries.
            </p>
          </div>
        )}

        {/* No Results Found State */}
        {token && !loading && hasSearched && items.length === 0 && !searchError && (
          <div
            id="no-results-state"
            className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center max-w-md mx-auto space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]"
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-500 mx-auto">
              <SearchX className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              No matching entries found
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Nothing matched <span className="font-mono text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">"{query}"</span>. Try a different keyword or add a new entry.
            </p>
          </div>
        )}

        {/* Results List Component */}
        {token && !loading && items.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
              <span className="inline-flex items-center gap-1.5">
                Showing <strong className="text-slate-900 font-semibold">{items.length}</strong>{' '}
                {items.length === 1 ? 'entry' : 'entries'}
                {query.trim() && (
                  <>
                    {' '}for{' '}
                    <span className="font-mono text-slate-700 bg-white px-1.5 py-0.5 rounded-md border border-slate-200/80">
                      {query.trim()}
                    </span>
                  </>
                )}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Passwords & encrypted notes stay hidden until revealed
              </span>
            </div>

            <ResultsView
              items={items}
              revealedIds={revealedIds}
              decryptedPasswords={decryptedPasswords}
              decryptedNotes={decryptedNotes}
              decryptingPasswordIds={decryptingPasswordIds}
              decryptingNoteIds={decryptingNoteIds}
              onToggleRevealPassword={handleToggleRevealPassword}
              onResolvePassword={handleResolvePasswordForCopy}
              onRevealNotes={handleRevealNotes}
              onEdit={(item) => setEditingItem(item)}
              onDelete={(item) => setDeletingItem(item)}
              onNotify={addToast}
            />
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/70 py-4 mt-8 bg-white/70 backdrop-blur-xs text-center text-xs text-slate-500">
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 flex flex-col sm:flex-row items-center justify-between gap-2 font-mono text-[11px]">
          <span>KeyPass Manager • Client-Side RSA-OAEP + AES-256-GCM</span>
          <span className="text-slate-400">API: {baseUrl}</span>
        </div>
      </footer>

      {/* Modals & Dialogs */}
      <SettingsModal
        isOpen={isSettingsOpen}
        initialTab={settingsTab}
        currentToken={token}
        currentBaseUrl={baseUrl}
        isVaultUnlocked={isVaultUnlocked}
        onClose={() => setIsSettingsOpen(false)}
        onSaveToken={(t, exp) => saveToken(t, exp)}
        onSaveBaseUrl={(url) => saveBaseUrl(url)}
        onClearToken={handleClearToken}
        onUnlockVault={handleUnlockVault}
        onLockVault={handleLockVault}
        onNotify={addToast}
      />

      <AddKeyPassModal
        isOpen={isAddOpen}
        loading={addLoading}
        onClose={() => setIsAddOpen(false)}
        onSubmit={handleCreateSubmit}
        onNotify={addToast}
      />

      <EditKeyPassModal
        item={editingItem}
        privateKey={privateKey}
        loading={editLoading}
        onClose={() => setEditingItem(null)}
        onOpenVaultSettings={() => openSettings('privateKey')}
        onSubmit={handleEditSubmit}
        onNotify={addToast}
      />

      <DeleteConfirmModal
        item={deletingItem}
        loading={deleteLoading}
        onClose={() => setDeletingItem(null)}
        onConfirm={handleDeleteConfirm}
      />

      {/* Toasts */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
