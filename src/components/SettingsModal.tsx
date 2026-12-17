import React, { useState, useEffect, useRef } from 'react';
import { fetchOAuthToken, getApiBaseUrl } from '../api/client';
import {
  importPrivateKeyPem,
  isEncryptedPrivateKeyPem,
} from '../crypto/keypassCrypto';
import {
  X,
  Settings as SettingsIcon,
  Shield,
  Key,
  Server,
  Loader2,
  CheckCircle,
  LogOut,
  Lock,
  Unlock,
  Upload,
  KeyRound,
} from 'lucide-react';

export type SettingsTab = 'bearer' | 'oauth' | 'privateKey';

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  currentToken: string;
  currentBaseUrl: string;
  isVaultUnlocked: boolean;
  onClose: () => void;
  onSaveToken: (token: string, expiresInSeconds?: number) => void;
  onSaveBaseUrl: (url: string) => void;
  onClearToken: () => void;
  onUnlockVault: (privateKey: CryptoKey) => void;
  onLockVault: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  initialTab = 'bearer',
  currentToken,
  currentBaseUrl,
  isVaultUnlocked,
  onClose,
  onSaveToken,
  onSaveBaseUrl,
  onClearToken,
  onUnlockVault,
  onLockVault,
  onNotify,
}) => {
  const [bearerInput, setBearerInput] = useState('');
  const [baseUrlInput, setBaseUrlInput] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [fetchingToken, setFetchingToken] = useState(false);
  const [oauthError, setOauthError] = useState('');
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);

  // Memory-only Private Key import state (cleared immediately after import or modal close)
  const [pemInput, setPemInput] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [selectedKeyFileName, setSelectedKeyFileName] = useState('');
  const [unlockingKey, setUnlockingKey] = useState(false);
  const [keyError, setKeyError] = useState('');

  const bearerInputRef = useRef<HTMLTextAreaElement>(null);
  const clientIdInputRef = useRef<HTMLInputElement>(null);
  const pemInputRef = useRef<HTMLTextAreaElement>(null);
  const passphraseInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const needsPassphrase = isEncryptedPrivateKeyPem(pemInput);
  const isBusy = fetchingToken || unlockingKey;

  const clearPrivateKeyForm = () => {
    setPemInput('');
    setPassphrase('');
    setSelectedKeyFileName('');
    setKeyError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (isOpen) {
      setBearerInput(currentToken);
      setBaseUrlInput(currentBaseUrl || getApiBaseUrl());
      setOauthError('');
      setActiveTab(initialTab);
      clearPrivateKeyForm();
    } else {
      // Ensure sensitive form inputs are wiped whenever modal closes
      setClientSecret('');
      clearPrivateKeyForm();
    }
  }, [isOpen, currentToken, currentBaseUrl, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      if (activeTab === 'bearer') {
        bearerInputRef.current?.focus();
      } else if (activeTab === 'oauth') {
        clientIdInputRef.current?.focus();
      } else if (activeTab === 'privateKey') {
        pemInputRef.current?.focus();
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [isOpen, activeTab]);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isBusy, onClose]);

  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isBusy) {
      onClose();
    }
  };

  const handleSaveBearerToken = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bearerInput.trim()) {
      onNotify('Please enter a valid Bearer token.', 'error');
      return;
    }
    onSaveToken(bearerInput.trim());
    onSaveBaseUrl(baseUrlInput.trim());
    onNotify('Authorization token saved to local storage!', 'success');
    onClose();
  };

  const handleFetchOAuthToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim() || !clientSecret.trim()) {
      setOauthError('Both Client ID and Client Secret are required.');
      return;
    }

    setOauthError('');
    setFetchingToken(true);

    try {
      const targetBaseUrl = baseUrlInput.trim() || getApiBaseUrl();
      const res = await fetchOAuthToken(
        clientId.trim(),
        clientSecret.trim(),
        targetBaseUrl
      );
      if (res.access_token) {
        onSaveToken(res.access_token, res.expires_in);
        onSaveBaseUrl(targetBaseUrl);
        setClientSecret(''); // Clear secret from form memory immediately
        onNotify('Successfully obtained OAuth Bearer token & saved to local storage!', 'success');
        onClose();
      } else {
        setOauthError('No access token received from server.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to retrieve OAuth token.';
      setOauthError(msg);
    } finally {
      setFetchingToken(false);
    }
  };

  const handleKeyFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setKeyError('');
    try {
      const text = await file.text();
      setPemInput(text);
      setSelectedKeyFileName(file.name);
      if (isEncryptedPrivateKeyPem(text)) {
        setTimeout(() => passphraseInputRef.current?.focus(), 50);
      }
    } catch {
      setKeyError('Failed to read the selected key file.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleUnlockVaultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawPem = pemInput.trim();
    const rawPassphrase = passphrase;

    if (!rawPem) {
      setKeyError('Please upload a .pem/.key file or paste your RSA private key PEM.');
      return;
    }

    if (isEncryptedPrivateKeyPem(rawPem) && !rawPassphrase) {
      setKeyError('This private key is encrypted. Please enter your key passphrase.');
      passphraseInputRef.current?.focus();
      return;
    }

    setKeyError('');
    setUnlockingKey(true);

    try {
      const cryptoKey = await importPrivateKeyPem(rawPem, rawPassphrase || undefined);
      // Immediately clear raw PEM and passphrase from component state
      clearPrivateKeyForm();
      onUnlockVault(cryptoKey);
      onNotify('Vault unlocked. It will stay unlocked until you lock the vault.', 'success');
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to import private key.';
      setKeyError(msg);
    } finally {
      setUnlockingKey(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={handleBackdropClick}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full overflow-hidden my-8">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/80">
          <div className="flex items-center gap-2 text-indigo-600">
            <SettingsIcon className="w-5 h-5" />
            <h2 id="settings-modal-title" className="text-lg font-semibold text-slate-900">
              Settings & Vault Security
            </h2>
          </div>
          <button
            type="button"
            id="btn-close-settings-modal"
            onClick={onClose}
            disabled={isBusy}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-50"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5">
          {/* API Base URL configuration */}
          <div>
            <label
              htmlFor="settings-base-url-input"
              className="block text-xs font-medium text-slate-700 mb-1 flex items-center gap-1.5"
            >
              <Server className="w-3.5 h-3.5 text-indigo-600" />
              <span>Backend API Base URL</span>
            </label>
            <input
              type="text"
              id="settings-base-url-input"
              value={baseUrlInput}
              onChange={(e) => setBaseUrlInput(e.target.value)}
              placeholder="http://localhost:5204"
              className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Default: <code className="text-slate-700 font-semibold bg-slate-100 px-1 py-0.5 rounded">VITE_API_BASE_URL</code> (HTTP: 5204 / HTTPS: 7044)
            </p>
          </div>

          {/* Status Summary Cards: Auth Token + Vault Private Key */}
          <div className="space-y-2.5">
            {/* Auth Token Status */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Shield className={`w-4 h-4 shrink-0 ${currentToken ? 'text-emerald-600' : 'text-amber-600'}`} />
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    {currentToken ? 'Authorization Token Active' : 'No Token Configured'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {currentToken
                      ? 'Saved in local storage (persists across refreshes)'
                      : 'API requests will return 401 Unauthorized'}
                  </p>
                </div>
              </div>
              {currentToken && (
                <button
                  type="button"
                  id="btn-clear-auth-token"
                  onClick={() => {
                    onClearToken();
                    setBearerInput('');
                    onNotify('Authorization token cleared.', 'info');
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-xs font-medium transition-colors shadow-xs shrink-0"
                  title="Clear token and sign out"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Clear Token</span>
                </button>
              )}
            </div>

            {/* Vault Private Key Status */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {isVaultUnlocked ? (
                  <Unlock className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <Lock className="w-4 h-4 shrink-0 text-slate-500" />
                )}
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    {isVaultUnlocked ? 'Vault Unlocked' : 'Vault Locked'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {isVaultUnlocked
                      ? 'Non-extractable RSA key saved in browser IndexedDB until locked'
                      : 'Load your RSA private key to decrypt passwords and notes'}
                  </p>
                </div>
              </div>
              {isVaultUnlocked && (
                <button
                  type="button"
                  id="btn-settings-lock-vault"
                  onClick={() => {
                    onLockVault();
                    clearPrivateKeyForm();
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded text-xs font-medium transition-colors shadow-xs shrink-0"
                  title="Wipe private key and revealed secrets from memory"
                >
                  <Lock className="w-3 h-3" />
                  <span>Lock Vault</span>
                </button>
              )}
            </div>
          </div>

          {/* Section Tabs */}
          <div className="border-b border-slate-200 flex gap-4">
            <button
              type="button"
              id="tab-bearer-token"
              onClick={() => setActiveTab('bearer')}
              className={`pb-2 text-xs font-medium border-b-2 transition-colors ${
                activeTab === 'bearer'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Bearer Token
            </button>
            <button
              type="button"
              id="tab-oauth-client"
              onClick={() => setActiveTab('oauth')}
              className={`pb-2 text-xs font-medium border-b-2 transition-colors ${
                activeTab === 'oauth'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Client Credentials
            </button>
            <button
              type="button"
              id="tab-private-key"
              onClick={() => setActiveTab('privateKey')}
              className={`pb-2 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
                activeTab === 'privateKey'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Private Key</span>
            </button>
          </div>

          {/* Tab 1: Direct Bearer Token */}
          {activeTab === 'bearer' && (
            <form onSubmit={handleSaveBearerToken} className="space-y-4">
              <div>
                <label
                  htmlFor="settings-bearer-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Bearer Token
                </label>
                <textarea
                  ref={bearerInputRef}
                  id="settings-bearer-input"
                  rows={3}
                  value={bearerInput}
                  onChange={(e) => setBearerInput(e.target.value)}
                  placeholder="Paste your Bearer token here..."
                  className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  id="btn-save-bearer-token"
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition-colors shadow-xs"
                >
                  <CheckCircle className="w-4 h-4" />
                  <span>Save Token</span>
                </button>
              </div>
            </form>
          )}

          {/* Tab 2: Client Credentials Grant */}
          {activeTab === 'oauth' && (
            <form onSubmit={handleFetchOAuthToken} className="space-y-4">
              {oauthError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {oauthError}
                </div>
              )}

              <p className="text-xs text-slate-500">
                Obtains a token via <code className="text-slate-800 font-semibold bg-slate-100 px-1 py-0.5 rounded">POST /oauth/token</code>. Secrets are not saved or committed.
              </p>

              <div>
                <label
                  htmlFor="oauth-client-id"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Client ID
                </label>
                <input
                  ref={clientIdInputRef}
                  type="text"
                  id="oauth-client-id"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="e.g. keypass-client-123"
                  className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs"
                />
              </div>

              <div>
                <label
                  htmlFor="oauth-client-secret"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Client Secret
                </label>
                <input
                  type="password"
                  id="oauth-client-secret"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder="Enter secret (kept in temporary memory)"
                  className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  id="btn-fetch-oauth-token"
                  disabled={fetchingToken}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 text-white rounded-lg text-sm font-medium transition-colors shadow-xs"
                >
                  {fetchingToken ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Requesting Token...</span>
                    </>
                  ) : (
                    <>
                      <Key className="w-4 h-4" />
                      <span>Request Access Token</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Tab 3: Private Key (Memory-Only) */}
          {activeTab === 'privateKey' && (
            <form onSubmit={handleUnlockVaultSubmit} className="space-y-4">
              {keyError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {keyError}
                </div>
              )}

              <p className="text-xs text-slate-500 leading-relaxed">
                Import your RSA private key (<code className="text-slate-700 font-semibold bg-slate-100 px-1 py-0.5 rounded">PKCS#8 PEM</code>) to decrypt passwords and notes strictly in your browser. The key is imported as non-extractable and persisted in browser IndexedDB so the vault stays unlocked across reloads until you click Lock Vault. Raw PEM text and passphrases are never saved.
              </p>

              {/* Upload PEM File */}
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="settings-private-key-file"
                  className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload .pem / .key File</span>
                  <input
                    ref={fileInputRef}
                    id="settings-private-key-file"
                    type="file"
                    accept=".pem,.key"
                    onChange={handleKeyFileChange}
                    className="sr-only"
                  />
                </label>
                {selectedKeyFileName && (
                  <span className="text-xs text-slate-600 font-mono truncate">
                    Loaded: {selectedKeyFileName}
                  </span>
                )}
              </div>

              {/* Paste PEM Textarea */}
              <div>
                <label
                  htmlFor="settings-private-key-pem"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Or Paste Private Key PEM
                </label>
                <textarea
                  ref={pemInputRef}
                  id="settings-private-key-pem"
                  rows={4}
                  value={pemInput}
                  onChange={(e) => {
                    setPemInput(e.target.value);
                    if (keyError) setKeyError('');
                  }}
                  placeholder={'-----BEGIN ENCRYPTED PRIVATE KEY-----\n...\n-----END ENCRYPTED PRIVATE KEY-----'}
                  spellCheck={false}
                  autoComplete="off"
                  className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs"
                />
              </div>

              {/* Conditional Passphrase Prompt for Encrypted PKCS#8 */}
              {needsPassphrase && (
                <div>
                  <label
                    htmlFor="settings-private-key-passphrase"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Private Key Passphrase <span className="text-rose-500">*</span>
                  </label>
                  <input
                    ref={passphraseInputRef}
                    type="password"
                    id="settings-private-key-passphrase"
                    value={passphrase}
                    onChange={(e) => {
                      setPassphrase(e.target.value);
                      if (keyError) setKeyError('');
                    }}
                    placeholder="Enter passphrase to unlock encrypted key"
                    autoComplete="off"
                    className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Passphrase is used once in memory to decrypt the key and cleared immediately.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                {isVaultUnlocked && (
                  <button
                    type="button"
                    id="btn-tab-lock-vault"
                    onClick={() => {
                      onLockVault();
                      clearPrivateKeyForm();
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-sm font-medium transition-colors shadow-xs"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Lock Vault</span>
                  </button>
                )}
                <button
                  type="submit"
                  id="btn-unlock-vault"
                  disabled={unlockingKey || !pemInput.trim()}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 text-white rounded-lg text-sm font-medium transition-colors shadow-xs"
                >
                  {unlockingKey ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Unlocking...</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-4 h-4" />
                      <span>{isVaultUnlocked ? 'Replace Private Key' : 'Unlock Vault'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
