import React from 'react';
import {
  KeyRound,
  Plus,
  Settings,
  Lock,
  Unlock,
} from 'lucide-react';

interface HeaderProps {
  isAuthenticated: boolean;
  isVaultUnlocked: boolean;
  onOpenSettings: () => void;
  onOpenVaultSettings: () => void;
  onLockVault: () => void;
  onOpenAddModal: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isAuthenticated,
  isVaultUnlocked,
  onOpenSettings,
  onOpenVaultSettings,
  onLockVault,
  onOpenAddModal,
}) => {
  return (
    <header
      id="header-bar"
      className="bg-white/85 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-30"
    >
      <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 h-16 flex items-center justify-between gap-4">
        {/* Brand */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-sm shadow-indigo-500/25 shrink-0">
            <KeyRound className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[15px] sm:text-base font-bold text-slate-900 tracking-tight leading-none truncate">
              KeyPass Manager
            </h1>
            <p className="text-[11px] font-medium text-slate-500 mt-1 truncate">
              Encrypted Semantic Vault
            </p>
          </div>
        </div>

        {/* Status Pills & Primary Actions */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Unified Vault Status + Lock Control */}
          {isVaultUnlocked ? (
            <div
              id="vault-status-badge"
              className="inline-flex items-center rounded-full bg-emerald-50/90 border border-emerald-200/90 p-0.5 text-xs font-medium"
            >
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-emerald-700">
                <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden sm:inline">Vault Unlocked</span>
                <span className="sm:hidden">Unlocked</span>
              </span>
              <button
                type="button"
                id="btn-header-lock-vault"
                onClick={onLockVault}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 border border-emerald-200/80 shadow-2xs transition-colors cursor-pointer"
                title="Lock vault and clear private key and revealed secrets"
              >
                <Lock className="w-3 h-3 text-slate-500" />
                <span className="hidden md:inline">Lock</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              id="vault-status-badge"
              onClick={onOpenVaultSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border bg-slate-100/90 hover:bg-slate-200/80 text-slate-700 border-slate-200/90 transition-colors cursor-pointer"
              title="Vault is locked. Click to load your RSA private key in Settings."
            >
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">Vault Locked</span>
              <span className="sm:hidden">Locked</span>
            </button>
          )}

          {/* Subtle Auth Status Indicator */}
          <button
            type="button"
            id="auth-status-badge"
            onClick={onOpenSettings}
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
              isAuthenticated
                ? 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200/90'
                : 'bg-amber-50 hover:bg-amber-100/80 text-amber-800 border-amber-200'
            }`}
            title={isAuthenticated ? 'Bearer token active' : 'Configure Bearer token'}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isAuthenticated ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <span>{isAuthenticated ? 'Authorized' : 'Token Required'}</span>
          </button>

          <div className="hidden sm:block h-5 w-px bg-slate-200/90 mx-0.5" />

          {/* Add Entry Button */}
          <button
            type="button"
            id="btn-open-add-modal"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-sm shadow-indigo-600/20 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Entry</span>
          </button>

          {/* Settings Button */}
          <button
            type="button"
            id="btn-open-settings-modal"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200/90 hover:border-slate-300 rounded-xl text-xs sm:text-sm font-medium transition-colors shadow-2xs focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-2 cursor-pointer"
            aria-label="Settings and Authentication"
          >
            <Settings className="w-4 h-4 text-slate-500" />
            <span className="hidden md:inline">Settings</span>
          </button>
        </div>
      </div>
    </header>
  );
};
