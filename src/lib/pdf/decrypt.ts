import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFString,
} from 'pdf-lib';

const PDF_PADDING = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41,
  0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80,
  0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function md5(data: Uint8Array): Uint8Array {
  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array([
    0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee,
    0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be,
    0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa,
    0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed,
    0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c,
    0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05,
    0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039,
    0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1,
    0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
  ]);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const msgLen = data.length;
  const msgBitLen = msgLen * 8;
  const msgLenPadded = (msgLen + 9 + 63) & ~63;
  const msg = new Uint8Array(msgLenPadded);
  msg.set(data);
  msg[msgLen] = 0x80;

  const view = new DataView(msg.buffer);
  view.setUint32(msgLenPadded - 8, msgBitLen >>> 0, true);
  view.setUint32(msgLenPadded - 4, Math.floor(msgBitLen / 0x100000000), true);

  for (let offset = 0; offset < msgLenPadded; offset += 64) {
    const chunk = new Uint32Array(msg.buffer, offset, 16);
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let i = 0; i < 64; i++) {
      let f = 0;
      let g = 0;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      f = (f + a + K[i] + chunk[g]) >>> 0;
      a = d;
      d = c;
      c = b;
      b = (b + ((f << S[i]) | (f >>> (32 - S[i])))) >>> 0;
    }

    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

function rc4Process(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;

  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
  }

  const out = new Uint8Array(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 0xff;
    j = (j + s[i]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
    out[k] = data[k] ^ s[(s[i] + s[j]) & 0xff];
  }
  return out;
}

const PDF_DOC_EXTENDED_MAP: Record<number, number> = {
  0x02d8: 0x18, 0x02c7: 0x19, 0x02c6: 0x1a, 0x02d9: 0x1b, 0x02dd: 0x1c,
  0x02db: 0x1d, 0x02da: 0x1e, 0x02dc: 0x1f, 0x2022: 0x80, 0x2020: 0x81,
  0x2021: 0x82, 0x2026: 0x83, 0x2014: 0x84, 0x2013: 0x85, 0x0192: 0x86,
  0x2044: 0x87, 0x2039: 0x88, 0x203a: 0x89, 0x2212: 0x8a, 0x2030: 0x8b,
  0x201e: 0x8c, 0x201c: 0x8d, 0x201d: 0x8e, 0x2018: 0x8f, 0x2019: 0x90,
  0x201a: 0x91, 0x2122: 0x92, 0xfb01: 0x93, 0xfb02: 0x94, 0x0141: 0x95,
  0x0152: 0x96, 0x0160: 0x97, 0x0178: 0x98, 0x017d: 0x99, 0x0131: 0x9a,
  0x0142: 0x9b, 0x0153: 0x9c, 0x0161: 0x9d, 0x017e: 0x9e, 0x20ac: 0xa0,
};

function encodePdfDocPassword(password: string): Uint8Array {
  const bytes = new Uint8Array(password.length);
  for (let i = 0; i < password.length; i++) {
    const code = password.charCodeAt(i);
    if (code <= 0xff) {
      bytes[i] = code;
    } else {
      bytes[i] = PDF_DOC_EXTENDED_MAP[code] ?? (code & 0xff);
    }
  }
  return bytes;
}

function padPasswordBytes(password: string | Uint8Array): Uint8Array {
  const bytes = typeof password === 'string' ? encodePdfDocPassword(password) : password;
  const padded = new Uint8Array(32);
  if (bytes.length >= 32) {
    padded.set(bytes.slice(0, 32));
  } else {
    padded.set(bytes);
    padded.set(PDF_PADDING.slice(0, 32 - bytes.length), bytes.length);
  }
  return padded;
}

function computeFileEncryptionKey(
  paddedPwd: Uint8Array,
  ownerEntry: Uint8Array,
  permissions: number,
  fileId: Uint8Array,
  revision: number,
  keyLenBytes: number,
  encryptMetadata: boolean
): Uint8Array {
  const extraLen = !encryptMetadata && revision >= 4 ? 4 : 0;
  const input = new Uint8Array(32 + ownerEntry.length + 4 + fileId.length + extraLen);
  let offset = 0;
  input.set(paddedPwd, offset);
  offset += 32;
  input.set(ownerEntry, offset);
  offset += ownerEntry.length;
  input[offset++] = permissions & 0xff;
  input[offset++] = (permissions >> 8) & 0xff;
  input[offset++] = (permissions >> 16) & 0xff;
  input[offset++] = (permissions >> 24) & 0xff;
  input.set(fileId, offset);
  offset += fileId.length;
  if (extraLen === 4) {
    input.set([0xff, 0xff, 0xff, 0xff], offset);
  }

  let hash = md5(input);
  if (revision >= 3) {
    for (let i = 0; i < 50; i++) {
      hash = md5(hash.slice(0, keyLenBytes));
    }
  }
  return hash.slice(0, keyLenBytes);
}

function computeExpectedUserEntry(
  encKey: Uint8Array,
  fileId: Uint8Array,
  revision: number
): Uint8Array {
  if (revision === 2) {
    return rc4Process(encKey, PDF_PADDING);
  }
  const hashInput = new Uint8Array(PDF_PADDING.length + fileId.length);
  hashInput.set(PDF_PADDING);
  hashInput.set(fileId, PDF_PADDING.length);
  let result = rc4Process(encKey, md5(hashInput));
  for (let i = 1; i <= 19; i++) {
    const iterKey = new Uint8Array(encKey.length);
    for (let j = 0; j < encKey.length; j++) {
      iterKey[j] = encKey[j] ^ i;
    }
    result = rc4Process(iterKey, result);
  }
  return result;
}

function recoverUserPasswordFromOwner(
  ownerPassword: string,
  ownerEntry: Uint8Array,
  revision: number,
  keyLenBytes: number
): Uint8Array {
  const paddedOwner = padPasswordBytes(ownerPassword);
  let hash = md5(paddedOwner);
  if (revision >= 3) {
    for (let i = 0; i < 50; i++) {
      hash = md5(hash);
    }
  }
  const ownerRc4Key = hash.slice(0, keyLenBytes);
  if (revision === 2) {
    return rc4Process(ownerRc4Key, ownerEntry);
  }
  let result: Uint8Array = new Uint8Array(ownerEntry);
  for (let i = 19; i >= 0; i--) {
    const iterKey = new Uint8Array(keyLenBytes);
    for (let j = 0; j < keyLenBytes; j++) {
      iterKey[j] = ownerRc4Key[j] ^ i;
    }
    result = rc4Process(iterKey, result);
  }
  return result;
}

function bytesEqual(a: Uint8Array, b: Uint8Array, len: number): boolean {
  if (a.length < len || b.length < len) return false;
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function computeObjectKey(
  encKey: Uint8Array,
  objectNum: number,
  generationNum: number,
  useAes: boolean
): Uint8Array {
  const extra = useAes ? 9 : 5;
  const keyInput = new Uint8Array(encKey.length + extra);
  keyInput.set(encKey);
  keyInput[encKey.length] = objectNum & 0xff;
  keyInput[encKey.length + 1] = (objectNum >> 8) & 0xff;
  keyInput[encKey.length + 2] = (objectNum >> 16) & 0xff;
  keyInput[encKey.length + 3] = generationNum & 0xff;
  keyInput[encKey.length + 4] = (generationNum >> 8) & 0xff;
  if (useAes) {
    keyInput.set([0x73, 0x41, 0x6c, 0x54], encKey.length + 5); // "sAlT"
  }
  const digest = md5(keyInput);
  return digest.slice(0, Math.min(encKey.length + 5, 16));
}

async function decryptPayload(
  data: Uint8Array,
  objectNum: number,
  generationNum: number,
  encKey: Uint8Array,
  useAes: boolean
): Promise<Uint8Array> {
  if (data.length === 0) return data;
  const objKey = computeObjectKey(encKey, objectNum, generationNum, useAes);
  if (!useAes) {
    return rc4Process(objKey, data);
  }
  if (data.length < 16) return data;
  const iv = data.slice(0, 16);
  const cipher = data.slice(16);
  if (cipher.length === 0) return new Uint8Array(0);
  const keyBuf = new ArrayBuffer(objKey.length);
  new Uint8Array(keyBuf).set(objKey);
  const ivBuf = new ArrayBuffer(iv.length);
  new Uint8Array(ivBuf).set(iv);
  const cipherBuf = new ArrayBuffer(cipher.length);
  new Uint8Array(cipherBuf).set(cipher);

  if (!globalThis.crypto?.subtle) {
    throw new Error('AES PDF decryption requires a Web Crypto secure context (HTTPS or localhost).');
  }

  try {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      keyBuf,
      { name: 'AES-CBC' },
      false,
      ['decrypt']
    );
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-CBC', iv: ivBuf },
      cryptoKey,
      cipherBuf
    );
    return new Uint8Array(plainBuf);
  } catch {
    throw new Error('Failed to decrypt AES-protected PDF object payload. Verify your password.');
  }
}

function bytesToPdfStringValue(bytes: Uint8Array): string {
  const out = new Array<string>(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x5c) out[i] = '\\\\';
    else if (b === 0x28) out[i] = '\\(';
    else if (b === 0x29) out[i] = '\\)';
    else if (b === 0x0d) out[i] = '\\r';
    else if (b === 0x0a) out[i] = '\\n';
    else out[i] = String.fromCharCode(b);
  }
  return out.join('');
}

function isSignatureDict(dict: PDFDict): boolean {
  const type = dict.get(PDFName.of('Type'));
  const typeName = type && typeof (type as PDFName).asString === 'function' ? (type as PDFName).asString() : null;
  if (typeName === '/Sig' || typeName === '/DocTimeStamp') return true;
  if (typeName !== null) return false;
  const byteRange = dict.get(PDFName.of('ByteRange'));
  return byteRange instanceof PDFArray && byteRange.size() === 4 && dict.has(PDFName.of('Contents'));
}

function shouldSkipDictKey(keyName: string, isSigDict: boolean): boolean {
  if (keyName === '/Length' || keyName === '/Filter' || keyName === '/DecodeParms') return true;
  return isSigDict && keyName === '/Contents';
}

async function decryptStringsInObject(
  obj: unknown,
  objectNum: number,
  generationNum: number,
  encKey: Uint8Array,
  useAes: boolean,
  seen: WeakSet<object>
): Promise<void> {
  if (!obj || typeof obj !== 'object' || seen.has(obj)) return;

  if (obj instanceof PDFString) {
    seen.add(obj);
    const decrypted = await decryptPayload(obj.asBytes(), objectNum, generationNum, encKey, useAes);
    (obj as unknown as { value: string }).value = bytesToPdfStringValue(decrypted);
  } else if (obj instanceof PDFHexString) {
    seen.add(obj);
    const decrypted = await decryptPayload(obj.asBytes(), objectNum, generationNum, encKey, useAes);
    let hex = '';
    for (let i = 0; i < decrypted.length; i++) {
      hex += decrypted[i].toString(16).padStart(2, '0').toUpperCase();
    }
    (obj as unknown as { value: string }).value = hex;
  } else if (obj instanceof PDFDict) {
    seen.add(obj);
    const isSigDict = isSignatureDict(obj);
    for (const [key, value] of obj.entries()) {
      if (!shouldSkipDictKey(key.asString(), isSigDict)) {
        await decryptStringsInObject(value, objectNum, generationNum, encKey, useAes, seen);
      }
    }
  } else if (obj instanceof PDFArray) {
    seen.add(obj);
    for (const element of obj.asArray()) {
      await decryptStringsInObject(element, objectNum, generationNum, encKey, useAes, seen);
    }
  }
}

/**
 * Verifies the password and decrypts Standard Security Handler objects/streams in-place.
 */
export async function decryptPdfDocument(
  doc: PDFDocument,
  password: string = ''
): Promise<void> {
  const trailer = doc.context.trailerInfo as { Encrypt?: unknown; ID?: PDFArray | unknown[] };
  if (!trailer.Encrypt) {
    throw new Error('This PDF is not password-protected.');
  }

  const encryptDict = doc.context.lookup(trailer.Encrypt as never);
  if (!(encryptDict instanceof PDFDict)) {
    throw new Error('Invalid PDF encryption dictionary.');
  }

  const filterObj = encryptDict.get(PDFName.of('Filter'));
  const filterName = filterObj instanceof PDFName ? filterObj.asString() : '';
  if (filterName && filterName !== '/Standard') {
    throw new Error(`Unsupported PDF encryption filter: ${filterName}.`);
  }

  const vObj = encryptDict.get(PDFName.of('V'));
  const rObj = encryptDict.get(PDFName.of('R'));
  const pObj = encryptDict.get(PDFName.of('P'));
  const lengthObj = encryptDict.get(PDFName.of('Length'));
  const oObj = encryptDict.get(PDFName.of('O'));
  const uObj = encryptDict.get(PDFName.of('U'));
  const encMetaObj = encryptDict.get(PDFName.of('EncryptMetadata'));

  const version = vObj instanceof PDFNumber ? vObj.asNumber() : 1;
  const revision = rObj instanceof PDFNumber ? rObj.asNumber() : 2;
  const permissions = pObj instanceof PDFNumber ? pObj.asNumber() : 0;
  const keyBits = lengthObj instanceof PDFNumber ? lengthObj.asNumber() : version === 1 ? 40 : 128;
  const keyLenBytes = Math.max(5, Math.min(16, Math.floor(keyBits / 8)));
  const encryptMetadata = encMetaObj instanceof PDFBool ? encMetaObj.asBoolean() : true;

  if (version >= 5 || revision >= 5) {
    throw new Error(
      'This PDF uses AES-256 encryption (R5/R6), which is not supported for in-memory stream decryption.'
    );
  }

  let stmF = '/V2';
  let strF = '/V2';
  if (version === 4) {
    const stmName = encryptDict.get(PDFName.of('StmF'));
    const strName = encryptDict.get(PDFName.of('StrF'));
    const cfDict = doc.context.lookup(encryptDict.get(PDFName.of('CF')));
    const resolveMethod = (name: unknown): string => {
      if (!(name instanceof PDFName) || name.asString() === '/Identity') return '/Identity';
      if (cfDict instanceof PDFDict) {
        const entry = doc.context.lookup(cfDict.get(name) as never);
        if (entry instanceof PDFDict) {
          const cfm = doc.context.lookup(entry.get(PDFName.of('CFM')) as never);
          if (cfm instanceof PDFName) return cfm.asString();
        }
      }
      return '/V2';
    };
    stmF = resolveMethod(stmName);
    strF = resolveMethod(strName);
  }
  const streamUsesAes = stmF === '/AESV2';
  const stringUsesAes = strF === '/AESV2';

  const readEntryBytes = (entry: unknown): Uint8Array => {
    const resolved = doc.context.lookup(entry as never);
    if (resolved instanceof PDFHexString || resolved instanceof PDFString) {
      return resolved.asBytes();
    }
    return new Uint8Array(0);
  };

  const ownerEntry = readEntryBytes(oObj);
  const userEntry = readEntryBytes(uObj);

  const idArray = doc.context.lookup(trailer.ID as never);
  const rawFirstId =
    idArray instanceof PDFArray
      ? idArray.get(0)
      : Array.isArray(idArray)
        ? idArray[0]
        : undefined;
  const firstId = doc.context.lookup(rawFirstId as never);
  const fileId =
    firstId && typeof (firstId as PDFHexString).asBytes === 'function'
      ? (firstId as PDFHexString).asBytes()
      : new Uint8Array(0);

  const compareLen = revision === 2 ? 32 : 16;

  // 1. Check password as user password
  const candidatePwd = password ?? '';
  let encKey = computeFileEncryptionKey(
    padPasswordBytes(candidatePwd),
    ownerEntry,
    permissions,
    fileId,
    revision,
    keyLenBytes,
    encryptMetadata
  );
  let valid = bytesEqual(computeExpectedUserEntry(encKey, fileId, revision), userEntry, compareLen);

  // 2. Otherwise check password as owner password
  if (!valid && candidatePwd.length > 0 && ownerEntry.length === 32) {
    const recoveredUser = recoverUserPasswordFromOwner(
      candidatePwd,
      ownerEntry,
      revision,
      keyLenBytes
    );
    const ownerCandidateKey = computeFileEncryptionKey(
      padPasswordBytes(recoveredUser),
      ownerEntry,
      permissions,
      fileId,
      revision,
      keyLenBytes,
      encryptMetadata
    );
    if (
      bytesEqual(
        computeExpectedUserEntry(ownerCandidateKey, fileId, revision),
        userEntry,
        compareLen
      )
    ) {
      encKey = ownerCandidateKey;
      valid = true;
    }
  }

  if (!valid) {
    throw new Error('Incorrect PDF password. Please check your password and try again.');
  }

  const seen = new WeakSet<object>();
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    const objectNum = ref.objectNumber;
    const generationNum = ref.generationNumber || 0;

    if (trailer.Encrypt === ref) continue;
    if (obj instanceof PDFDict) {
      const filter = obj.get(PDFName.of('Filter'));
      if (filter instanceof PDFName && filter.asString() === '/Standard') continue;
    }

    if (obj instanceof PDFRawStream) {
      const type = obj.dict.get(PDFName.of('Type'));
      const typeStr = type instanceof PDFName ? type.asString() : '';
      if (typeStr === '/XRef' || typeStr === '/Sig') continue;
      if (typeStr === '/Metadata' && !encryptMetadata) continue;

      if (stmF !== '/Identity') {
        (obj as unknown as { contents: Uint8Array }).contents = await decryptPayload(
          obj.contents,
          objectNum,
          generationNum,
          encKey,
          streamUsesAes
        );
      }
      if (strF !== '/Identity') {
        await decryptStringsInObject(
          obj.dict,
          objectNum,
          generationNum,
          encKey,
          stringUsesAes,
          seen
        );
      }
    } else if (strF !== '/Identity') {
      await decryptStringsInObject(obj, objectNum, generationNum, encKey, stringUsesAes, seen);
    }
  }

  delete trailer.Encrypt;
}
