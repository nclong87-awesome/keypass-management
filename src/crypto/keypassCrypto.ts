const RSA_ENVELOPE_PREFIX = 'rsa-oaep+aes256gcm';
const NONCE_LENGTH_BYTES = 12;
const TAG_LENGTH_BYTES = 16;
const AES_KEY_LENGTH_BYTES = 32;

const OID_PBES2 = '1.2.840.113549.1.5.13';
const OID_PBKDF2 = '1.2.840.113549.1.5.12';

const PRF_HASH_BY_OID: Record<string, 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'> = {
  '1.2.840.113549.2.7': 'SHA-1',
  '1.2.840.113549.2.9': 'SHA-256',
  '1.2.840.113549.2.10': 'SHA-384',
  '1.2.840.113549.2.11': 'SHA-512',
};

const AES_CBC_BITS_BY_OID: Record<string, 128 | 192 | 256> = {
  '2.16.840.1.101.3.4.1.2': 128,
  '2.16.840.1.101.3.4.1.22': 192,
  '2.16.840.1.101.3.4.1.42': 256,
};

// Explicit infinite-loop guards for ASN.1 DER parsing
const MAX_ASN1_DEPTH = 16;
const MAX_ASN1_CHILDREN = 64;
const MAX_OID_BYTES = 32;
const MAX_LENGTH_OCTETS = 4;

interface Asn1Element {
  tag: number;
  contentStart: number;
  contentLength: number;
  nextOffset: number;
}

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto is unavailable in this browser context. Please use HTTPS or localhost.'
    );
  }
  return subtle;
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const normalized = base64.replace(/\s+/g, '');
  const binary = atob(normalized);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sliceBytes(
  source: Uint8Array,
  start: number,
  end: number
): Uint8Array<ArrayBuffer> {
  const length = Math.max(0, end - start);
  const buffer = new ArrayBuffer(length);
  const copy = new Uint8Array(buffer);
  copy.set(source.subarray(start, end));
  return copy;
}

function readAsn1Element(
  bytes: Uint8Array,
  offset: number,
  depth: number
): Asn1Element {
  if (depth > MAX_ASN1_DEPTH) {
    throw new Error(
      `LoopGuardError: ASN.1 parsing exceeded MAX_ASN1_DEPTH (${MAX_ASN1_DEPTH}).`
    );
  }
  if (offset >= bytes.length) {
    throw new Error('Malformed ASN.1 structure: unexpected end of data.');
  }

  const tag = bytes[offset];
  let cursor = offset + 1;
  if (cursor >= bytes.length) {
    throw new Error('Malformed ASN.1 structure: missing length byte.');
  }

  const firstLenByte = bytes[cursor++];
  let contentLength = 0;

  if ((firstLenByte & 0x80) === 0) {
    contentLength = firstLenByte;
  } else {
    const numOctets = firstLenByte & 0x7f;
    if (numOctets === 0 || numOctets > MAX_LENGTH_OCTETS) {
      throw new Error('Unsupported or malformed ASN.1 length encoding.');
    }
    if (cursor + numOctets > bytes.length) {
      throw new Error('Malformed ASN.1 structure: truncated length field.');
    }
    for (let i = 0; i < numOctets; i++) {
      contentLength = (contentLength << 8) | bytes[cursor++];
    }
  }

  const contentStart = cursor;
  const nextOffset = contentStart + contentLength;
  if (nextOffset > bytes.length) {
    throw new Error('Malformed ASN.1 structure: element exceeds buffer bounds.');
  }

  return { tag, contentStart, contentLength, nextOffset };
}

function readAsn1Children(
  bytes: Uint8Array,
  parent: Asn1Element,
  depth: number
): Asn1Element[] {
  const children: Asn1Element[] = [];
  let cursor = parent.contentStart;
  const end = parent.nextOffset;
  let count = 0;

  while (cursor < end) {
    if (count >= MAX_ASN1_CHILDREN) {
      throw new Error(
        `LoopGuardError: readAsn1Children exceeded MAX_ASN1_CHILDREN (${MAX_ASN1_CHILDREN}).`
      );
    }
    const child = readAsn1Element(bytes, cursor, depth + 1);
    children.push(child);
    cursor = child.nextOffset;
    count++;
  }

  return children;
}

function decodeOid(bytes: Uint8Array, el: Asn1Element): string {
  if (el.tag !== 0x06 || el.contentLength === 0) {
    throw new Error('Expected ASN.1 OBJECT IDENTIFIER.');
  }
  if (el.contentLength > MAX_OID_BYTES) {
    throw new Error(
      `LoopGuardError: OID length exceeded MAX_OID_BYTES (${MAX_OID_BYTES}).`
    );
  }

  const first = bytes[el.contentStart];
  const arcs: number[] = [Math.floor(first / 40), first % 40];
  let value = 0;

  for (let i = 1; i < el.contentLength; i++) {
    const b = bytes[el.contentStart + i];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) {
      arcs.push(value);
      value = 0;
    }
  }

  return arcs.join('.');
}

function decodePositiveInteger(bytes: Uint8Array, el: Asn1Element): number {
  if (el.tag !== 0x02 || el.contentLength === 0) {
    throw new Error('Expected ASN.1 INTEGER.');
  }
  let result = 0;
  for (let i = 0; i < el.contentLength; i++) {
    result = result * 256 + bytes[el.contentStart + i];
  }
  return result;
}

function parsePemBlock(pem: string): { label: string; der: Uint8Array<ArrayBuffer> } {
  const trimmed = pem.trim();
  const match = trimmed.match(
    /^-----BEGIN ([A-Z0-9 ]+)-----([\s\S]+?)-----END \1-----$/
  );
  if (!match) {
    throw new Error(
      'Invalid PEM format. Expected a PKCS#8 private key starting with -----BEGIN PRIVATE KEY----- or -----BEGIN ENCRYPTED PRIVATE KEY-----.'
    );
  }

  const label = match[1];
  const body = match[2].replace(/\s+/g, '');
  if (!body) {
    throw new Error('PEM block is empty.');
  }

  try {
    return { label, der: base64ToBytes(body) };
  } catch {
    throw new Error('PEM body is not valid Base64.');
  }
}

async function decryptEncryptedPkcs8Der(
  der: Uint8Array,
  passphrase: string
): Promise<Uint8Array<ArrayBuffer>> {
  const subtle = getSubtleCrypto();

  // EncryptedPrivateKeyInfo ::= SEQUENCE { encryptionAlgorithm, encryptedData }
  const root = readAsn1Element(der, 0, 0);
  if (root.tag !== 0x30) {
    throw new Error('Invalid encrypted PKCS#8 structure.');
  }
  const rootChildren = readAsn1Children(der, root, 0);
  if (rootChildren.length < 2) {
    throw new Error('Incomplete encrypted PKCS#8 structure.');
  }

  const encAlgSeq = rootChildren[0];
  const encryptedDataEl = rootChildren[1];
  if (encAlgSeq.tag !== 0x30 || encryptedDataEl.tag !== 0x04) {
    throw new Error('Malformed encrypted PKCS#8 fields.');
  }

  const encAlgChildren = readAsn1Children(der, encAlgSeq, 1);
  if (encAlgChildren.length < 2) {
    throw new Error('Missing encryption algorithm parameters.');
  }

  const encAlgOid = decodeOid(der, encAlgChildren[0]);
  if (encAlgOid !== OID_PBES2) {
    throw new Error(
      `Unsupported encrypted key algorithm (${encAlgOid}). Only PBES2 PKCS#8 keys are supported.`
    );
  }

  // PBES2-params ::= SEQUENCE { keyDerivationFunc, encryptionScheme }
  const pbes2Params = encAlgChildren[1];
  if (pbes2Params.tag !== 0x30) {
    throw new Error('Invalid PBES2 parameters.');
  }
  const pbes2Children = readAsn1Children(der, pbes2Params, 2);
  if (pbes2Children.length < 2) {
    throw new Error('Incomplete PBES2 parameters.');
  }

  // keyDerivationFunc ::= AlgorithmIdentifier (PBKDF2)
  const kdfChildren = readAsn1Children(der, pbes2Children[0], 3);
  if (kdfChildren.length < 2) {
    throw new Error('Incomplete PBKDF2 algorithm identifier.');
  }
  const kdfOid = decodeOid(der, kdfChildren[0]);
  if (kdfOid !== OID_PBKDF2) {
    throw new Error(
      `Unsupported PBES2 KDF (${kdfOid}). Only PBKDF2 is supported.`
    );
  }

  const pbkdf2Params = readAsn1Children(der, kdfChildren[1], 4);
  if (pbkdf2Params.length < 2 || pbkdf2Params[0].tag !== 0x04) {
    throw new Error('Malformed PBKDF2 parameters.');
  }

  const salt = sliceBytes(
    der,
    pbkdf2Params[0].contentStart,
    pbkdf2Params[0].nextOffset
  );
  const iterations = decodePositiveInteger(der, pbkdf2Params[1]);
  if (!Number.isFinite(iterations) || iterations < 1) {
    throw new Error('Invalid PBKDF2 iteration count.');
  }

  // Optional keyLength (INTEGER) and optional prf (SEQUENCE)
  let prfHash: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512' = 'SHA-1';
  for (let i = 2; i < pbkdf2Params.length; i++) {
    const param = pbkdf2Params[i];
    if (param.tag === 0x30) {
      const prfChildren = readAsn1Children(der, param, 5);
      if (prfChildren.length >= 1) {
        const prfOid = decodeOid(der, prfChildren[0]);
        const mappedHash = PRF_HASH_BY_OID[prfOid];
        if (!mappedHash) {
          throw new Error(`Unsupported PBKDF2 PRF (${prfOid}).`);
        }
        prfHash = mappedHash;
      }
    }
  }

  // encryptionScheme ::= AlgorithmIdentifier (AES-CBC)
  const schemeChildren = readAsn1Children(der, pbes2Children[1], 3);
  if (schemeChildren.length < 2 || schemeChildren[1].tag !== 0x04) {
    throw new Error('Malformed PBES2 encryption scheme.');
  }
  const cipherOid = decodeOid(der, schemeChildren[0]);
  const keyBits = AES_CBC_BITS_BY_OID[cipherOid];
  if (!keyBits) {
    throw new Error(
      `Unsupported PBES2 cipher (${cipherOid}). Only AES-128/192/256-CBC is supported.`
    );
  }
  const iv = sliceBytes(
    der,
    schemeChildren[1].contentStart,
    schemeChildren[1].nextOffset
  );
  if (iv.byteLength !== 16) {
    throw new Error('Invalid AES-CBC IV length in encrypted private key.');
  }

  const encryptedData = sliceBytes(
    der,
    encryptedDataEl.contentStart,
    encryptedDataEl.nextOffset
  );

  const passphraseBytes = new TextEncoder().encode(passphrase);
  try {
    const baseKey = await subtle.importKey(
      'raw',
      passphraseBytes,
      'PBKDF2',
      false,
      ['deriveKey']
    );

    const aesKey = await subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations,
        hash: prfHash,
      },
      baseKey,
      {
        name: 'AES-CBC',
        length: keyBits,
      },
      false,
      ['decrypt']
    );

    const decryptedBuffer = await subtle.decrypt(
      {
        name: 'AES-CBC',
        iv,
      },
      aesKey,
      encryptedData
    );

    return new Uint8Array(decryptedBuffer);
  } catch {
    throw new Error(
      'Failed to unlock private key. Please check your passphrase and try again.'
    );
  } finally {
    passphraseBytes.fill(0);
  }
}

/**
 * Checks whether a field value uses the hardened KeyPass RSA-OAEP + AES-256-GCM envelope format.
 */
export function isRsaEncrypted(value: string): boolean {
  if (!value || !value.startsWith(`${RSA_ENVELOPE_PREFIX}$`)) {
    return false;
  }
  const parts = value.split('$');
  return (
    parts.length === 5 &&
    parts[0] === RSA_ENVELOPE_PREFIX &&
    parts[1].length > 0 &&
    parts[2].length > 0 &&
    parts[4].length > 0
  );
}

/**
 * Returns true if the PEM string is a passphrase-encrypted PKCS#8 private key.
 */
export function isEncryptedPrivateKeyPem(pem: string): boolean {
  return pem.trim().startsWith('-----BEGIN ENCRYPTED PRIVATE KEY-----');
}

/**
 * Imports an unencrypted or PBES2 passphrase-encrypted PKCS#8 RSA private key PEM
 * as a non-extractable WebCrypto RSA-OAEP (SHA-256) CryptoKey.
 */
export async function importPrivateKeyPem(
  pem: string,
  passphrase?: string
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const { label, der } = parsePemBlock(pem);

  let pkcs8Der: Uint8Array<ArrayBuffer> | null = null;

  try {
    if (label === 'PRIVATE KEY') {
      pkcs8Der = der;
    } else if (label === 'ENCRYPTED PRIVATE KEY') {
      if (!passphrase) {
        throw new Error('Passphrase is required to unlock this encrypted private key.');
      }
      pkcs8Der = await decryptEncryptedPkcs8Der(der, passphrase);
    } else {
      throw new Error(
        `Unsupported PEM type "${label}". Please provide a PKCS#8 private key (BEGIN PRIVATE KEY or BEGIN ENCRYPTED PRIVATE KEY).`
      );
    }

    try {
      return await subtle.importKey(
        'pkcs8',
        pkcs8Der,
        {
          name: 'RSA-OAEP',
          hash: 'SHA-256',
        },
        false,
        ['decrypt']
      );
    } catch {
      if (label === 'ENCRYPTED PRIVATE KEY') {
        throw new Error(
          'Failed to import unlocked private key. Please verify your passphrase and ensure this is an RSA PKCS#8 key.'
        );
      }
      throw new Error(
        'Failed to import private key. Ensure it is a valid RSA PKCS#8 private key.'
      );
    }
  } finally {
    if (pkcs8Der && pkcs8Der !== der) {
      pkcs8Der.fill(0);
    }
    der.fill(0);
  }
}

/**
 * Decrypts an RSA-OAEP + AES-256-GCM KeyPass field strictly client-side in WebCrypto.
 * Plaintext or empty values are returned as-is.
 */
export async function decryptKeyPassField(
  ciphertext: string,
  privateKey: CryptoKey,
  recordId: string,
  fieldName: 'password' | 'notes'
): Promise<string> {
  if (!ciphertext || !isRsaEncrypted(ciphertext)) {
    return ciphertext;
  }

  const subtle = getSubtleCrypto();
  const parts = ciphertext.split('$');
  const [, wrappedKeyB64, nonceB64, cipherB64, tagB64] = parts;

  let wrappedKey: Uint8Array<ArrayBuffer>;
  let nonce: Uint8Array<ArrayBuffer>;
  let cipherBytes: Uint8Array<ArrayBuffer>;
  let tagBytes: Uint8Array<ArrayBuffer>;

  try {
    wrappedKey = base64ToBytes(wrappedKeyB64);
    nonce = base64ToBytes(nonceB64);
    cipherBytes = cipherB64 ? base64ToBytes(cipherB64) : new Uint8Array(new ArrayBuffer(0));
    tagBytes = base64ToBytes(tagB64);
  } catch {
    throw new Error(
      `Failed to decrypt ${fieldName}: ciphertext envelope is malformed.`
    );
  }

  if (nonce.byteLength !== NONCE_LENGTH_BYTES || tagBytes.byteLength !== TAG_LENGTH_BYTES) {
    throw new Error(
      `Failed to decrypt ${fieldName}: invalid encryption envelope parameters.`
    );
  }

  let rawAesKeyBytes: Uint8Array | null = null;

  try {
    const rawAesKeyBuffer = await subtle.decrypt(
      { name: 'RSA-OAEP' },
      privateKey,
      wrappedKey
    );

    rawAesKeyBytes = new Uint8Array(rawAesKeyBuffer);
    if (rawAesKeyBytes.byteLength !== AES_KEY_LENGTH_BYTES) {
      throw new Error('Unexpected AES key length.');
    }

    const aesKey = await subtle.importKey(
      'raw',
      rawAesKeyBuffer,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );

    const cipherPlusTagBuffer = new ArrayBuffer(
      cipherBytes.byteLength + tagBytes.byteLength
    );
    const cipherPlusTag = new Uint8Array(cipherPlusTagBuffer);
    cipherPlusTag.set(cipherBytes, 0);
    cipherPlusTag.set(tagBytes, cipherBytes.byteLength);

    const aad = new TextEncoder().encode(
      `keypass:${fieldName.toLowerCase()}:${recordId.trim().toLowerCase()}`
    );

    const plaintextBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: nonce,
        additionalData: aad,
        tagLength: 128,
      },
      aesKey,
      cipherPlusTag
    );

    return new TextDecoder().decode(plaintextBuffer);
  } catch {
    throw new Error(
      `Unable to decrypt ${fieldName}. Verify that the loaded private key matches the server's KeyPassPublicKey and that the data has not been tampered with.`
    );
  } finally {
    if (rawAesKeyBytes) {
      rawAesKeyBytes.fill(0);
    }
  }
}
