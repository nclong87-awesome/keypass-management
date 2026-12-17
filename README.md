# KeyPass Manager

React + TypeScript + Vite web client for the hardened LocalMcp KeyPass API, featuring client-side RSA-OAEP + AES-256-GCM decryption strictly in the browser.

## Local Development

1. Install dependencies and start the dev server:
   ```bash
   npm install
   npm run dev
   ```
2. Copy `.env.example` to `.env` and set `VITE_API_BASE_URL` if your LocalMcp backend runs on a non-default URL (default: `http://localhost:5204`).
3. **LocalMcp CORS configuration:** Add your frontend dev origin (for example `http://localhost:9000` or `http://localhost:5173`, depending on your Vite port) to `CorsAllowedOrigins` in LocalMcp's `.env` file so browser API requests succeed.

## Hardened Encryption & Vault Behavior

- **Search endpoint:** Uses `POST /api/keypass/search` with JSON body `{ "query": string, "top": number }`.
- **Write endpoints:** `POST /api/keypass` and `PATCH /api/keypass/{id}` send plaintext `password` and `notes`; the server encrypts them using its configured `KeyPassPublicKey`.
- **Client-side decryption:** Open **Settings → Private Key** to upload a `.pem`/`.key` file or paste a PKCS#8 RSA private key (supports both unencrypted `BEGIN PRIVATE KEY` and PBES2 passphrase-encrypted `BEGIN ENCRYPTED PRIVATE KEY`).
- **Vault security:**
  - The private key is imported as a non-extractable WebCrypto `CryptoKey` and persisted in browser `IndexedDB` so the vault stays unlocked when you reopen the app, until you click **Lock Vault**.
  - Raw PEM text, passphrases, decrypted passwords, and decrypted notes are never persisted in `localStorage`, `sessionStorage`, `IndexedDB`, or cookies; raw PEM and passphrase inputs are cleared immediately after import.
  - Passwords (`******`) and encrypted notes (`Encrypted note`) stay hidden by default and decrypt lazily per row on Reveal.
  - Revealed passwords and decrypted notes are cleared on search refresh, entry deletion, vault lock, or sign-out.
  - Editing an entry while the vault is locked disables the notes input and omits `notes` from `PATCH` so existing encrypted notes are never overwritten.
