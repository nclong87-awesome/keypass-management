import React, { useState, useEffect } from 'react';
import { KeyPass } from '../types';
import { isRsaEncrypted } from '../crypto/keypassCrypto';
import { NotesModal } from './NotesModal';
import {
  Eye,
  EyeOff,
  Copy,
  Check,
  Edit2,
  Trash2,
  ExternalLink,
  ShieldAlert,
  Calendar,
  User,
  FileText,
  Lock,
  Loader2,
} from 'lucide-react';

interface ResultsViewProps {
  items: KeyPass[];
  revealedIds: Set<string>;
  decryptedPasswords: Record<string, string>;
  decryptedNotes: Record<string, string>;
  decryptingPasswordIds: Set<string>;
  decryptingNoteIds: Set<string>;
  onToggleRevealPassword: (item: KeyPass) => Promise<void> | void;
  onResolvePassword: (item: KeyPass) => Promise<string | null>;
  onRevealNotes: (item: KeyPass) => Promise<string | null>;
  onEdit: (item: KeyPass) => void;
  onDelete: (item: KeyPass) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

const AVATAR_STYLES = [
  'bg-indigo-100/90 text-indigo-700 ring-indigo-200/80',
  'bg-sky-100/90 text-sky-700 ring-sky-200/80',
  'bg-emerald-100/90 text-emerald-700 ring-emerald-200/80',
  'bg-violet-100/90 text-violet-700 ring-violet-200/80',
  'bg-amber-100/90 text-amber-800 ring-amber-200/80',
  'bg-rose-100/90 text-rose-700 ring-rose-200/80',
];

function getAvatarMeta(title: string): { initials: string; style: string } {
  const cleaned = title.trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : cleaned.slice(0, 2).toUpperCase() || 'KP';

  let hash = 0;
  for (let i = 0; i < cleaned.length; i++) {
    hash = (hash * 31 + cleaned.charCodeAt(i)) % AVATAR_STYLES.length;
  }
  return {
    initials,
    style: AVATAR_STYLES[Math.abs(hash) % AVATAR_STYLES.length],
  };
}

export const ResultsView: React.FC<ResultsViewProps> = ({
  items,
  revealedIds,
  decryptedPasswords,
  decryptedNotes,
  decryptingPasswordIds,
  decryptingNoteIds,
  onToggleRevealPassword,
  onResolvePassword,
  onRevealNotes,
  onEdit,
  onDelete,
  onNotify,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyingPasswordId, setCopyingPasswordId] = useState<string | null>(null);
  const [copiedUsernameId, setCopiedUsernameId] = useState<string | null>(null);
  const [selectedNotesItem, setSelectedNotesItem] = useState<KeyPass | null>(null);

  // Close NotesModal if decrypted notes were cleared (e.g. vault locked, refresh, delete, sign-out)
  useEffect(() => {
    if (selectedNotesItem && decryptedNotes[selectedNotesItem.id] === undefined) {
      setSelectedNotesItem(null);
    }
  }, [selectedNotesItem, decryptedNotes]);

  const handleCopyPassword = async (item: KeyPass) => {
    if (!item.password || item.password === '[unavailable]') {
      onNotify('Password is unavailable for this entry.', 'error');
      return;
    }

    let plaintext: string | null =
      revealedIds.has(item.id) && decryptedPasswords[item.id] !== undefined
        ? decryptedPasswords[item.id]
        : null;

    if (plaintext === null) {
      setCopyingPasswordId(item.id);
      try {
        plaintext = await onResolvePassword(item);
      } finally {
        setCopyingPasswordId((prev) => (prev === item.id ? null : prev));
      }
      if (plaintext === null) {
        return;
      }
    }

    try {
      await navigator.clipboard.writeText(plaintext);
      setCopiedId(item.id);
      onNotify(`Password for ${item.title} copied to clipboard!`, 'success');
      setTimeout(() => {
        setCopiedId(null);
      }, 2000);
    } catch {
      onNotify('Failed to copy password to clipboard.', 'error');
    }
  };

  const handleCopyUsername = async (item: KeyPass) => {
    if (!item.username) return;

    try {
      await navigator.clipboard.writeText(item.username);
      setCopiedUsernameId(item.id);
      onNotify(`Username for ${item.title} copied to clipboard!`, 'success');
      setTimeout(() => {
        setCopiedUsernameId(null);
      }, 2000);
    } catch {
      onNotify('Failed to copy username to clipboard.', 'error');
    }
  };

  const handleCopyUrl = async (url: string, title: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onNotify(`URL for ${title} copied to clipboard!`, 'success');
    } catch {
      onNotify('Failed to copy URL to clipboard.', 'error');
    }
  };

  const handleOpenNotes = async (item: KeyPass) => {
    const decrypted = await onRevealNotes(item);
    if (decrypted !== null) {
      setSelectedNotesItem(item);
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return '—';
    try {
      return new Date(dateString).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    } catch {
      return dateString;
    }
  };

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4" id="results-view-container">
      {/* Desktop Table View */}
      <div className="hidden lg:block overflow-hidden bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse table-fixed" id="results-desktop-table">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 pl-5 pr-4 w-[24%]">Entry</th>
                <th className="py-3.5 px-4 w-[18%]">Username</th>
                <th className="py-3.5 px-4 w-[21%]">Password</th>
                <th className="py-3.5 px-4 w-[13%]">URL</th>
                <th className="py-3.5 px-4 w-[12%]">Notes</th>
                <th className="py-3.5 px-4 w-[12%]">Modified</th>
                <th className="py-3.5 pl-3 pr-5 w-[96px] text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {items.map((item) => {
                const isRevealed = revealedIds.has(item.id);
                const isUnavailable = item.password === '[unavailable]';
                const isEmptyPassword = !item.password;
                const isDecryptingPwd = decryptingPasswordIds.has(item.id);
                const isCopyingPwd = copyingPasswordId === item.id;
                const revealedPwd = decryptedPasswords[item.id];
                const canCopyPassword =
                  !isUnavailable && !isEmptyPassword && !isCopyingPwd;

                const hasNotes = Boolean(item.notes);
                const hasEncryptedNote = hasNotes && isRsaEncrypted(item.notes);
                const isDecryptingNote = decryptingNoteIds.has(item.id);
                const revealedNote = decryptedNotes[item.id];
                const avatar = getAvatarMeta(item.title);

                return (
                  <tr
                    key={item.id}
                    id={`keypass-row-${item.id}`}
                    className="hover:bg-indigo-50/35 transition-colors group"
                  >
                    {/* Entry Avatar + Title + Group */}
                    <td className="py-3.5 pl-5 pr-4 align-middle overflow-hidden">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl ring-1 flex items-center justify-center text-xs font-bold tracking-tight shrink-0 ${avatar.style}`}
                        >
                          {avatar.initials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div
                            className="font-semibold text-slate-900 truncate leading-snug"
                            title={item.title}
                          >
                            {item.title}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            {item.group && (
                              <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-medium truncate max-w-[110px]">
                                {item.group}
                              </span>
                            )}
                            <span
                              className="text-[11px] text-slate-400 font-mono truncate"
                              title={`ID: ${item.id}`}
                            >
                              {item.id.slice(0, 8)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Username */}
                    <td className="py-3.5 px-4 align-middle overflow-hidden">
                      {item.username ? (
                        <div className="inline-flex items-center gap-1 max-w-full bg-slate-100/80 hover:bg-slate-100 border border-slate-200/80 rounded-lg pl-2.5 pr-1 py-1 transition-colors">
                          <span
                            className="text-slate-700 font-mono text-xs truncate"
                            title={item.username}
                          >
                            {item.username}
                          </span>
                          <button
                            type="button"
                            id={`btn-copy-username-${item.id}`}
                            onClick={() => handleCopyUsername(item)}
                            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-white transition-colors shrink-0 cursor-pointer"
                            aria-label={`Copy username for ${item.title}`}
                            title={`Copy username for ${item.title}`}
                          >
                            {copiedUsernameId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-300 text-xs">—</span>
                      )}
                    </td>

                    {/* Password field with lazy reveal and copy (disabled until revealed) */}
                    <td className="py-3.5 px-4 align-middle overflow-hidden">
                      {isUnavailable ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs font-medium">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                          <span>[Unavailable]</span>
                        </div>
                      ) : isEmptyPassword ? (
                        <span className="text-slate-300 text-xs">—</span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <div
                            className={`flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs font-mono truncate transition-colors ${
                              isRevealed
                                ? 'bg-indigo-50/70 border-indigo-200 text-indigo-900 font-semibold select-all'
                                : 'bg-slate-50/90 border-slate-200/80 text-slate-400 tracking-[0.2em] select-none'
                            }`}
                            aria-label={`Password field for ${item.title}`}
                          >
                            {isRevealed && revealedPwd !== undefined ? revealedPwd : '******'}
                          </div>

                          {/* Toggle reveal */}
                          <button
                            type="button"
                            id={`btn-toggle-password-${item.id}`}
                            onClick={() => onToggleRevealPassword(item)}
                            disabled={isDecryptingPwd}
                            className={`p-1.5 rounded-lg border transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
                              isRevealed
                                ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                                : 'bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 border-slate-200/90'
                            }`}
                            aria-label={
                              isRevealed
                                ? `Hide password for ${item.title}`
                                : `Reveal password for ${item.title}`
                            }
                            title={
                              isRevealed
                                ? `Hide password for ${item.title}`
                                : `Reveal password for ${item.title}`
                            }
                          >
                            {isDecryptingPwd ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isRevealed ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {/* Copy password (decrypts on demand without revealing) */}
                          <button
                            type="button"
                            id={`btn-copy-password-${item.id}`}
                            onClick={() => void handleCopyPassword(item)}
                            disabled={!canCopyPassword}
                            className={`p-1.5 rounded-lg transition-colors border shrink-0 ${
                              !canCopyPassword
                                ? 'bg-slate-50/70 text-slate-300 cursor-not-allowed border-slate-100'
                                : 'bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 border-slate-200/90 cursor-pointer'
                            }`}
                            aria-label={`Copy password for ${item.title}`}
                            title={`Copy password for ${item.title}`}
                          >
                            {isCopyingPwd ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      )}
                    </td>

                    {/* URL */}
                    <td className="py-3.5 px-4 align-middle overflow-hidden">
                      {item.url ? (
                        <div className="flex items-center gap-1 min-w-0 max-w-full">
                          <a
                            href={item.url.startsWith('http') ? item.url : `https://${item.url}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-indigo-600 hover:text-indigo-700 text-xs inline-flex items-center gap-1 truncate hover:underline font-medium min-w-0"
                            title={item.url}
                          >
                            <span className="truncate">{item.url.replace(/^https?:\/\//, '')}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(item.url, item.title)}
                            className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded shrink-0 transition-colors cursor-pointer"
                            title="Copy URL"
                            aria-label={`Copy URL for ${item.title}`}
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-300 text-xs">—</span>
                      )}
                    </td>

                    {/* Notes */}
                    <td className="py-3.5 px-4 align-middle overflow-hidden">
                      {hasNotes ? (
                        <button
                          type="button"
                          id={`btn-view-notes-${item.id}`}
                          onClick={() => handleOpenNotes(item)}
                          disabled={isDecryptingNote}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors max-w-full text-xs font-medium cursor-pointer disabled:opacity-50 ${
                            revealedNote !== undefined
                              ? 'bg-indigo-50/80 hover:bg-indigo-100 text-indigo-800 border-indigo-200'
                              : hasEncryptedNote
                                ? 'bg-amber-50/80 hover:bg-amber-100 text-amber-800 border-amber-200/90'
                                : 'bg-slate-100/80 hover:bg-slate-200 text-slate-700 border-slate-200'
                          }`}
                          title={
                            revealedNote !== undefined
                              ? 'Click to view decrypted notes'
                              : hasEncryptedNote
                                ? 'Encrypted note — click to reveal'
                                : 'Click to reveal notes'
                          }
                        >
                          {isDecryptingNote ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : revealedNote !== undefined ? (
                            <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          ) : hasEncryptedNote ? (
                            <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          )}
                          <span className="truncate">
                            {revealedNote !== undefined
                              ? 'View note'
                              : hasEncryptedNote
                                ? 'Encrypted note'
                                : 'Hidden note'}
                          </span>
                        </button>
                      ) : (
                        <span className="text-slate-300 text-xs">—</span>
                      )}
                    </td>

                    {/* Modified */}
                    <td className="py-3.5 px-4 align-middle text-xs text-slate-500 overflow-hidden">
                      <div
                        className="truncate"
                        title={
                          item.updatedAt
                            ? `Modified: ${formatDate(item.updatedAt)} (Created: ${formatDate(item.createdAt)})`
                            : `Created: ${formatDate(item.createdAt)}`
                        }
                      >
                        {formatDate(item.updatedAt || item.createdAt)}
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 pl-3 pr-5 align-middle text-right shrink-0">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          id={`btn-edit-entry-${item.id}`}
                          onClick={() => onEdit(item)}
                          className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-900 border border-slate-200/90 transition-colors cursor-pointer"
                          aria-label={`Edit entry ${item.title}`}
                          title="Edit entry"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          id={`btn-delete-entry-${item.id}`}
                          onClick={() => onDelete(item)}
                          className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200/90 hover:border-rose-200 transition-colors cursor-pointer"
                          aria-label={`Delete entry ${item.title}`}
                          title="Delete entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Stacked Cards View */}
      <div className="lg:hidden space-y-3" id="results-mobile-cards">
        {items.map((item) => {
          const isRevealed = revealedIds.has(item.id);
          const isUnavailable = item.password === '[unavailable]';
          const isEmptyPassword = !item.password;
          const isDecryptingPwd = decryptingPasswordIds.has(item.id);
          const isCopyingPwd = copyingPasswordId === item.id;
          const revealedPwd = decryptedPasswords[item.id];
          const canCopyPassword =
            !isUnavailable && !isEmptyPassword && !isCopyingPwd;

          const hasNotes = Boolean(item.notes);
          const hasEncryptedNote = hasNotes && isRsaEncrypted(item.notes);
          const isDecryptingNote = decryptingNoteIds.has(item.id);
          const revealedNote = decryptedNotes[item.id];
          const avatar = getAvatarMeta(item.title);

          return (
            <div
              key={item.id}
              id={`keypass-card-${item.id}`}
              className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-10px_rgba(15,23,42,0.08)] space-y-3.5"
            >
              {/* Header: Avatar, Title & Actions */}
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl ring-1 flex items-center justify-center text-xs font-bold shrink-0 ${avatar.style}`}
                  >
                    {avatar.initials}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-900 text-sm sm:text-base truncate">
                      {item.title}
                    </h3>
                    <span className="text-[11px] font-mono text-slate-400">
                      {item.id.slice(0, 8)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    id={`btn-mobile-edit-${item.id}`}
                    onClick={() => onEdit(item)}
                    className="p-2 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200"
                    aria-label={`Edit entry ${item.title}`}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    id={`btn-mobile-delete-${item.id}`}
                    onClick={() => onDelete(item)}
                    className="p-2 rounded-lg bg-rose-50 text-rose-600 border border-rose-200"
                    aria-label={`Delete entry ${item.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Grid of details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {/* Username */}
                <div className="flex items-center justify-between gap-2 min-w-0 bg-slate-50/80 rounded-xl px-3 py-2 border border-slate-100">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-slate-800 font-mono truncate">
                      {item.username || '—'}
                    </span>
                  </div>
                  {item.username && (
                    <button
                      type="button"
                      id={`btn-mobile-copy-username-${item.id}`}
                      onClick={() => handleCopyUsername(item)}
                      className="p-1 text-slate-500 hover:text-slate-800 hover:bg-white rounded border border-slate-200/80 shrink-0 transition-colors"
                      aria-label={`Copy username for ${item.title}`}
                    >
                      {copiedUsernameId === item.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {/* URL */}
                <div className="flex items-center gap-2 bg-slate-50/80 rounded-xl px-3 py-2 border border-slate-100 min-w-0">
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  {item.url ? (
                    <a
                      href={item.url.startsWith('http') ? item.url : `https://${item.url}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-600 hover:underline truncate font-medium"
                    >
                      {item.url.replace(/^https?:\/\//, '')}
                    </a>
                  ) : (
                    <span className="text-slate-400 italic">No URL</span>
                  )}
                </div>
              </div>

              {/* Password control block */}
              <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="flex items-center gap-1 font-medium">
                    <Lock className="w-3 h-3 text-slate-400" />
                    Password
                  </span>
                  {isUnavailable && (
                    <span className="text-amber-700 font-medium text-[11px]">
                      [Unavailable]
                    </span>
                  )}
                </div>

                {isUnavailable ? (
                  <p className="text-xs text-amber-700 italic">
                    The backend returned an unavailable password indicator.
                  </p>
                ) : isEmptyPassword ? (
                  <p className="text-xs text-slate-400 italic">No password set.</p>
                ) : (
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex-1 border rounded-lg px-3 py-1.5 text-xs font-mono min-w-0 truncate ${
                        isRevealed
                          ? 'bg-indigo-50/70 border-indigo-200 text-indigo-900 font-semibold select-all'
                          : 'bg-white border-slate-200 text-slate-400 tracking-[0.2em] select-none'
                      }`}
                    >
                      {isRevealed && revealedPwd !== undefined ? revealedPwd : '******'}
                    </div>
                    <button
                      type="button"
                      id={`btn-mobile-toggle-pwd-${item.id}`}
                      onClick={() => onToggleRevealPassword(item)}
                      disabled={isDecryptingPwd}
                      className="p-2 bg-white text-slate-700 rounded-lg border border-slate-200 disabled:opacity-50"
                      aria-label={
                        isRevealed
                          ? `Hide password for ${item.title}`
                          : `Reveal password for ${item.title}`
                      }
                    >
                      {isDecryptingPwd ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isRevealed ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      id={`btn-mobile-copy-pwd-${item.id}`}
                      onClick={() => void handleCopyPassword(item)}
                      disabled={!canCopyPassword}
                      className={`p-2 rounded-lg border transition-colors ${
                        !canCopyPassword
                          ? 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                      aria-label={`Copy password for ${item.title}`}
                      title={`Copy password for ${item.title}`}
                    >
                      {isCopyingPwd ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : copiedId === item.id ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Notes */}
              {hasNotes && (
                <div className="text-xs text-slate-600 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 truncate flex-1 min-w-0">
                    {revealedNote !== undefined ? (
                      <>
                        <FileText className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span className="truncate text-slate-700">
                          {revealedNote.replace(/\s+/g, ' ')}
                        </span>
                      </>
                    ) : hasEncryptedNote ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100/80 text-amber-800 font-medium">
                          Encrypted note
                        </span>
                      </>
                    ) : (
                      <>
                        <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="text-slate-500">Hidden note</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    id={`btn-mobile-view-notes-${item.id}`}
                    onClick={() => handleOpenNotes(item)}
                    disabled={isDecryptingNote}
                    className="px-2.5 py-1 bg-white hover:bg-slate-100 text-indigo-600 font-semibold border border-slate-200 rounded-lg text-xs shrink-0 flex items-center gap-1 shadow-2xs transition-colors disabled:opacity-50"
                  >
                    {isDecryptingNote && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{revealedNote !== undefined ? 'View Notes' : 'Reveal Notes'}</span>
                  </button>
                </div>
              )}

              {/* Footer date */}
              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                <span className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {formatDate(item.updatedAt || item.createdAt)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Notes Detail Modal */}
      <NotesModal
        item={selectedNotesItem}
        notesText={selectedNotesItem ? (decryptedNotes[selectedNotesItem.id] ?? null) : null}
        onClose={() => setSelectedNotesItem(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
