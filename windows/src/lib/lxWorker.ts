/// <reference lib="webworker" />
import CryptoJS from 'crypto-js';
import { inflate, deflate } from 'pako';

// ---------------------------------------------------------------------------
// Byte helpers & LxBuffer (Node Buffer subset used by LX custom sources)
// ---------------------------------------------------------------------------

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

function toU8(input: unknown): Uint8Array {
  if (input instanceof Uint8Array) {
    return input.byteOffset === 0 && input.byteLength === input.buffer.byteLength
      ? input
      : input.slice();
  }
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength).slice();
  }
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input).slice();
  }
  if (Array.isArray(input)) {
    return Uint8Array.from(input as number[]);
  }
  if (input && typeof input === 'object' && (input as any).type === 'Buffer' && Array.isArray((input as any).data)) {
    return Uint8Array.from((input as any).data);
  }
  if (typeof input === 'string') {
    return textEncoder.encode(input);
  }
  throw new TypeError(`Unsupported buffer input: ${typeof input}`);
}

function u8ToLatin1(u8: Uint8Array): string {
  let out = '';
  for (let i = 0; i < u8.length; i += 0x8000) {
    out += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  }
  return out;
}

function latin1ToU8(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function u8ToBase64(u8: Uint8Array): string {
  return btoa(u8ToLatin1(u8));
}

function base64ToU8(str: string): Uint8Array {
  let cleaned = str.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, '');
  const rem = cleaned.length % 4;
  if (rem === 1) cleaned = cleaned.slice(0, -1);
  else if (rem > 1) cleaned += '='.repeat(4 - rem);
  return latin1ToU8(atob(cleaned));
}

function u8ToHex(u8: Uint8Array): string {
  let out = '';
  for (let i = 0; i < u8.length; i++) {
    out += (u8[i] < 16 ? '0' : '') + u8[i].toString(16);
  }
  return out;
}

function hexToU8(str: string): Uint8Array {
  const clean = str.length % 2 ? str.slice(0, -1) : str;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    const b = parseInt(clean.substr(i * 2, 2), 16);
    if (Number.isNaN(b)) return out.slice(0, i);
    out[i] = b;
  }
  return out;
}

function normalizeEncoding(enc?: string): string {
  return String(enc || 'utf8').toLowerCase().replace(/-/g, '');
}

function bufToString(buf: unknown, encoding?: string): string {
  const u8 = toU8(buf);
  switch (normalizeEncoding(encoding)) {
    case 'hex':
      return u8ToHex(u8);
    case 'base64':
      return u8ToBase64(u8);
    case 'base64url':
      return u8ToBase64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    case 'binary':
    case 'latin1':
      return u8ToLatin1(u8);
    case 'ascii':
      return u8ToLatin1(u8.map((b) => b & 0x7f));
    default:
      return textDecoder.decode(u8);
  }
}

class LxBuffer extends Uint8Array {
  override toString(encoding?: string): string {
    return bufToString(this, encoding);
  }
  toJSON() {
    return { type: 'Buffer', data: Array.from(this) };
  }
  equals(other: unknown): boolean {
    const b = toU8(other);
    if (b.length !== this.length) return false;
    for (let i = 0; i < b.length; i++) {
      if (b[i] !== this[i]) return false;
    }
    return true;
  }
}

function asBuffer(u8: Uint8Array): LxBuffer {
  if (u8 instanceof LxBuffer) return u8;
  Object.setPrototypeOf(u8, LxBuffer.prototype);
  return u8 as LxBuffer;
}

function bufferFrom(input: unknown, encoding?: string): LxBuffer {
  if (typeof input === 'string') {
    switch (normalizeEncoding(encoding)) {
      case 'hex':
        return asBuffer(hexToU8(input));
      case 'base64':
      case 'base64url':
        return asBuffer(base64ToU8(input));
      case 'binary':
      case 'latin1':
      case 'ascii':
        return asBuffer(latin1ToU8(input));
      default:
        return asBuffer(textEncoder.encode(input));
    }
  }
  return asBuffer(toU8(input).slice());
}

// ---------------------------------------------------------------------------
// Crypto helpers (AES-128/192/256 CBC/ECB PKCS7, MD5, Random, RSA_NO_PADDING)
// ---------------------------------------------------------------------------

function u8ToWordArray(u8: Uint8Array): CryptoJS.lib.WordArray {
  const words: number[] = [];
  for (let i = 0; i < u8.length; i++) {
    words[i >>> 2] |= (u8[i] & 0xff) << (24 - (i % 4) * 8);
  }
  return CryptoJS.lib.WordArray.create(words, u8.length);
}

function wordArrayToU8(wa: CryptoJS.lib.WordArray): Uint8Array {
  const out = new Uint8Array(wa.sigBytes);
  for (let i = 0; i < wa.sigBytes; i++) {
    out[i] = (wa.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
  }
  return out;
}

function aesEncrypt(buffer: unknown, mode: string, key: unknown, iv?: unknown): LxBuffer {
  const dataWa = u8ToWordArray(toU8(buffer));
  const keyWa = u8ToWordArray(toU8(key));
  const parts = String(mode).toLowerCase().split('-');
  if (parts.length !== 3 || parts[0] !== 'aes') {
    throw new Error(`Unsupported cipher: ${mode}`);
  }
  const cipherMode = parts[2] === 'ecb' ? CryptoJS.mode.ECB : parts[2] === 'cbc' ? CryptoJS.mode.CBC : null;
  if (!cipherMode) throw new Error(`Unsupported cipher mode: ${mode}`);

  const cfg: any = {
    mode: cipherMode,
    padding: CryptoJS.pad.Pkcs7,
  };
  if (parts[2] === 'cbc') {
    cfg.iv = u8ToWordArray(toU8(iv ?? new Uint8Array(16)));
  }
  const encrypted = CryptoJS.AES.encrypt(dataWa, keyWa, cfg);
  return asBuffer(wordArrayToU8(encrypted.ciphertext));
}

function readDerLen(bytes: Uint8Array, pos: { i: number }): number {
  let len = bytes[pos.i++];
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let k = 0; k < n; k++) len = (len << 8) | bytes[pos.i++];
  }
  return len;
}

function parseRsaPublicKey(pem: string): { n: bigint; e: bigint; byteLen: number } {
  const body = pem
    .split(/\r?\n/)
    .filter((l) => !l.startsWith('-----'))
    .join('')
    .replace(/\s+/g, '');
  let der = base64ToU8(body);
  const pos = { i: 0 };

  if (der[pos.i++] !== 0x30) throw new Error('Invalid RSA public key');
  readDerLen(der, pos);

  // If X.509 SubjectPublicKeyInfo, unwrap AlgorithmIdentifier + BIT STRING
  if (der[pos.i] === 0x30) {
    pos.i++;
    const algLen = readDerLen(der, pos);
    pos.i += algLen;
    if (der[pos.i++] !== 0x03) throw new Error('Invalid SPKI BIT STRING');
    const bitLen = readDerLen(der, pos);
    pos.i++; // unused bits
    der = der.subarray(pos.i, pos.i + bitLen - 1);
    pos.i = 0;
    if (der[pos.i++] !== 0x30) throw new Error('Invalid PKCS#1 RSAPublicKey');
    readDerLen(der, pos);
  }

  // Modulus INTEGER
  if (der[pos.i++] !== 0x02) throw new Error('Invalid RSA modulus');
  const nLen = readDerLen(der, pos);
  let nBytes = der.subarray(pos.i, pos.i + nLen);
  pos.i += nLen;
  while (nBytes.length > 0 && nBytes[0] === 0) nBytes = nBytes.subarray(1);

  // Exponent INTEGER
  if (der[pos.i++] !== 0x02) throw new Error('Invalid RSA exponent');
  const eLen = readDerLen(der, pos);
  const eBytes = der.subarray(pos.i, pos.i + eLen);

  const n = BigInt('0x' + u8ToHex(nBytes));
  const e = BigInt('0x' + u8ToHex(eBytes));
  return { n, e, byteLen: nBytes.length };
}

function modPow(base: bigint, exp: bigint, modulus: bigint): bigint {
  let result = 1n;
  base %= modulus;
  while (exp > 0n) {
    if (exp & 1n) result = (result * base) % modulus;
    exp >>= 1n;
    base = (base * base) % modulus;
  }
  return result;
}

function rsaEncrypt(buffer: unknown, keyPem: string): LxBuffer {
  const input = toU8(buffer);
  const { n, e, byteLen } = parseRsaPublicKey(keyPem);
  if (input.length > byteLen) throw new Error('RSA data too long');
  const m = input.length === 0 ? 0n : BigInt('0x' + u8ToHex(input));
  const c = modPow(m, e, n);
  let hex = c.toString(16);
  if (hex.length < byteLen * 2) hex = hex.padStart(byteLen * 2, '0');
  return asBuffer(hexToU8(hex));
}

function md5Hex(input: unknown): string {
  return CryptoJS.MD5(u8ToWordArray(toU8(input))).toString(CryptoJS.enc.Hex);
}

function randomBytes(size: number): LxBuffer {
  const count = Math.max(0, Math.floor(Number(size) || 0));
  const bytes = new Uint8Array(count);
  if (count > 0) crypto.getRandomValues(bytes);
  return asBuffer(bytes);
}

// ---------------------------------------------------------------------------
// Console capture & error helpers
// ---------------------------------------------------------------------------

function errorMessage(err: unknown): string {
  if (err == null) return 'Unknown error';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || String(err);
  if (typeof (err as any).message === 'string') return (err as any).message;
  try {
    return String(err);
  } catch {
    return 'Unknown error';
  }
}

function post(msg: any) {
  (self as DedicatedWorkerGlobalScope).postMessage(msg);
}

function formatLogArg(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v instanceof Error) return v.stack ? `${v.message}\n${v.stack}` : v.message;
  try {
    const j = JSON.stringify(v);
    return j === undefined ? String(v) : j;
  } catch {
    return String(v);
  }
}

const makeLogger = (level: string) => (...args: unknown[]) => {
  post({ type: 'log', level, message: args.map(formatLogArg).join(' ') });
};

(globalThis as any).console = {
  log: makeLogger('log'),
  info: makeLogger('info'),
  debug: makeLogger('debug'),
  trace: makeLogger('debug'),
  warn: makeLogger('warn'),
  error: makeLogger('error'),
  group: makeLogger('log'),
  groupEnd: () => {},
  time: () => {},
  timeEnd: () => {},
};

// ---------------------------------------------------------------------------
// LX Music `request` proxy bridge
// ---------------------------------------------------------------------------

type RequestCallback = (err: Error | null, resp: any, body: any) => void;
const pendingRequests = new Map<number, { cb: RequestCallback; binary: boolean }>();
let reqSeq = 0;

function urlEncode(obj: Record<string, any>): string {
  return Object.keys(obj)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k] == null ? '' : obj[k])}`)
    .join('&');
}

function headerValue(headers: Record<string, string>, name: string): string | undefined {
  const lower = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === lower) return headers[k];
  }
  return undefined;
}

function encodeMultipart(obj: Record<string, any>, headers: Record<string, string>): Uint8Array {
  const boundary = '----KumoneFormBoundary' + Math.random().toString(16).slice(2);
  let body = '';
  for (const k of Object.keys(obj)) {
    body += `--${boundary}\r\n`;
    body += `Content-Disposition: form-data; name="${String(k).replace(/"/g, '%22')}"\r\n\r\n`;
    body += `${obj[k] == null ? '' : obj[k]}\r\n`;
  }
  body += `--${boundary}--\r\n`;
  headers['Content-Type'] = `multipart/form-data; boundary=${boundary}`;
  return textEncoder.encode(body);
}

function lxRequest(url: string, optionsOrCb?: any, maybeCb?: RequestCallback) {
  let options = optionsOrCb;
  let cb = maybeCb;
  if (typeof options === 'function') {
    cb = options;
    options = {};
  }
  options = options || {};
  const callback: RequestCallback = typeof cb === 'function' ? cb : () => {};

  const headers: Record<string, string> = {};
  if (options.headers && typeof options.headers === 'object') {
    for (const k of Object.keys(options.headers)) {
      if (options.headers[k] != null) headers[k] = String(options.headers[k]);
    }
  }

  let bodyBytes: Uint8Array | null = null;
  if (options.body != null) {
    const raw = options.body;
    if (typeof raw === 'string') {
      bodyBytes = textEncoder.encode(raw);
    } else if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
      bodyBytes = toU8(raw);
    } else if (typeof raw === 'object') {
      const ct = String(headerValue(headers, 'content-type') || '');
      if (/x-www-form-urlencoded/i.test(ct)) {
        bodyBytes = textEncoder.encode(urlEncode(raw));
      } else {
        if (!ct) headers['Content-Type'] = 'application/json';
        bodyBytes = textEncoder.encode(JSON.stringify(raw));
      }
    } else {
      bodyBytes = textEncoder.encode(String(raw));
    }
  } else if (options.form && typeof options.form === 'object') {
    if (!headerValue(headers, 'content-type')) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    bodyBytes = textEncoder.encode(urlEncode(options.form));
  } else if (options.formData && typeof options.formData === 'object') {
    bodyBytes = encodeMultipart(options.formData, headers);
  }

  const reqId = ++reqSeq;
  const binary = options.binary === true;
  pendingRequests.set(reqId, { cb: callback, binary });

  post({
    type: 'http',
    reqId,
    url: String(url),
    method: String(options.method || 'GET').toUpperCase(),
    headers,
    bodyBase64: bodyBytes ? u8ToBase64(bodyBytes) : null,
    timeoutMs: typeof options.timeout === 'number' && options.timeout > 0 ? options.timeout : 15000,
  });

  return () => {
    pendingRequests.delete(reqId);
  };
}

// ---------------------------------------------------------------------------
// LX Event bus & API object
// ---------------------------------------------------------------------------

const EVENT_NAMES = {
  request: 'request',
  inited: 'inited',
  updateAlert: 'updateAlert',
};
const allSources = ['kw', 'kg', 'tx', 'wy', 'mg', 'local'];
const supportQualitys: Record<string, string[]> = {
  kw: ['128k', '320k', 'flac', 'flac24bit'],
  kg: ['128k', '320k', 'flac', 'flac24bit'],
  tx: ['128k', '320k', 'flac', 'flac24bit'],
  wy: ['128k', '320k', 'flac', 'flac24bit'],
  mg: ['128k', '320k', 'flac', 'flac24bit'],
  local: [],
};
const supportActions: Record<string, string[]> = {
  kw: ['musicUrl'],
  kg: ['musicUrl'],
  tx: ['musicUrl'],
  wy: ['musicUrl'],
  mg: ['musicUrl'],
  local: ['musicUrl', 'lyric', 'pic'],
};

let requestHandler: ((payload: any) => any) | null = null;
let isInited = false;
let isShowedUpdateAlert = false;
let lxRef: any = null;

function deepFreeze(obj: any) {
  if (obj == null || (typeof obj !== 'object' && typeof obj !== 'function')) return;
  if (Object.isFrozen(obj)) return;
  Object.freeze(obj);
  for (const k of Object.getOwnPropertyNames(obj)) {
    try {
      deepFreeze(obj[k]);
    } catch {}
  }
}

function installLx(scriptInfo: any) {
  const lx = {
    EVENT_NAMES,
    request: lxRequest,
    send(eventName: string, data: any) {
      return new Promise<void>((resolve, reject) => {
        if (!Object.values(EVENT_NAMES).includes(eventName)) {
          return reject(new Error(`The event is not supported: ${eventName}`));
        }
        if (eventName === EVENT_NAMES.inited) {
          if (isInited) return reject(new Error('Script is inited'));
          isInited = true;
          try {
            if (!data || !data.sources) throw new Error('Missing required parameter init info');
            const sources: Record<string, any> = {};
            for (const s of allSources) {
              const userSrc = data.sources[s];
              if (!userSrc || userSrc.type !== 'music') continue;
              const actions = Array.isArray(userSrc.actions) ? userSrc.actions : [];
              const qualitys = Array.isArray(userSrc.qualitys) ? userSrc.qualitys : [];
              sources[s] = {
                type: 'music',
                actions: supportActions[s].filter((a) => actions.includes(a)),
                qualitys: supportQualitys[s].filter((q) => qualitys.includes(q)),
              };
            }
            post({ type: 'inited', sources });
            resolve();
          } catch (err) {
            post({ type: 'initFailed', error: errorMessage(err) });
            reject(err);
          }
          return;
        }
        if (eventName === EVENT_NAMES.updateAlert) {
          if (isShowedUpdateAlert) return reject(new Error('The update alert can only be called once.'));
          if (!data || typeof data !== 'object' || typeof data.log !== 'string') {
            return reject(new Error('parameter format error.'));
          }
          isShowedUpdateAlert = true;
          post({
            type: 'updateAlert',
            log: data.log.length > 1024 ? data.log.slice(0, 1024) + '...' : data.log,
            updateUrl:
              typeof data.updateUrl === 'string' && /^https?:\/\//.test(data.updateUrl)
                ? data.updateUrl.slice(0, 1024)
                : null,
          });
          resolve();
        }
      });
    },
    on(eventName: string, handler: (payload: any) => any) {
      if (eventName !== EVENT_NAMES.request) {
        return Promise.reject(new Error(`The event is not supported: ${eventName}`));
      }
      requestHandler = handler;
      return Promise.resolve();
    },
    utils: {
      crypto: {
        aesEncrypt,
        rsaEncrypt,
        randomBytes,
        md5: md5Hex,
      },
      buffer: {
        from: bufferFrom,
        bufToString,
      },
      zlib: {
        inflate(buf: unknown) {
          return Promise.resolve().then(() => asBuffer(inflate(toU8(buf))));
        },
        deflate(data: unknown) {
          return Promise.resolve().then(() => asBuffer(deflate(toU8(data))));
        },
      },
    },
    currentScriptInfo: scriptInfo,
    version: '2.0.0',
    env: 'desktop',
  };

  deepFreeze(lx);
  lxRef = lx;
  Object.defineProperty(globalThis, 'lx', {
    value: lx,
    writable: false,
    configurable: false,
    enumerable: true,
  });
  if (!('window' in globalThis)) {
    (globalThis as any).window = globalThis;
  }
  if (!('Buffer' in globalThis)) {
    (globalThis as any).Buffer = {
      from: bufferFrom,
      isBuffer: (x: unknown) => x instanceof LxBuffer,
      alloc: (size: number, fill = 0) => {
        const u8 = new Uint8Array(Math.max(0, Math.floor(Number(size) || 0)));
        if (fill) u8.fill(Number(fill) & 0xff);
        return asBuffer(u8);
      },
      concat: (list: unknown[], totalLength?: number) => {
        const bufs = list.map(toU8);
        const len =
          typeof totalLength === 'number'
            ? totalLength
            : bufs.reduce((sum, b) => sum + b.length, 0);
        const out = new Uint8Array(len);
        let offset = 0;
        for (const b of bufs) {
          if (offset >= len) break;
          const slice = offset + b.length > len ? b.subarray(0, len - offset) : b;
          out.set(slice, offset);
          offset += slice.length;
        }
        return asBuffer(out);
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Host message dispatcher
// ---------------------------------------------------------------------------

self.onmessage = (event: MessageEvent) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'load') {
    try {
      installLx(msg.scriptInfo);
      // eslint-disable-next-line no-new-func
      const run = new Function(msg.script);
      run.call(globalThis);
    } catch (err) {
      post({ type: 'initFailed', error: errorMessage(err) });
    }
    return;
  }

  if (msg.type === 'httpResponse') {
    const entry = pendingRequests.get(msg.reqId);
    if (!entry) return;
    pendingRequests.delete(msg.reqId);
    if (msg.error) {
      entry.cb.call(lxRef, new Error(String(msg.error)), null, null);
      return;
    }
    try {
      const rawBuffer = asBuffer(msg.rawBase64 ? base64ToU8(msg.rawBase64) : new Uint8Array(0));
      let body: any;
      if (entry.binary) {
        body = rawBuffer;
      } else {
        const text = textDecoder.decode(rawBuffer);
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
      entry.cb.call(
        lxRef,
        null,
        {
          statusCode: msg.statusCode,
          statusMessage: msg.statusMessage,
          headers: msg.headers ?? {},
          bytes: rawBuffer.length,
          raw: rawBuffer,
          body,
        },
        body
      );
    } catch (err) {
      post({ type: 'log', level: 'error', message: errorMessage(err) });
    }
    return;
  }

  if (msg.type === 'dispatch') {
    const { callId, source, action, info } = msg;
    if (typeof requestHandler !== 'function') {
      post({ type: 'respond', callId, ok: false, result: 'Request event is not defined' });
      return;
    }
    try {
      Promise.resolve(requestHandler.call(lxRef, { source, action, info }))
        .then((response) => {
          if (action !== 'musicUrl') throw new Error(`Unsupported action: ${action}`);
          if (typeof response !== 'string' || response.length > 2048 || !/^https?:/.test(response)) {
            throw new Error('failed');
          }
          post({ type: 'respond', callId, ok: true, result: response });
        })
        .catch((err) => {
          post({ type: 'respond', callId, ok: false, result: errorMessage(err) });
        });
    } catch (err) {
      post({ type: 'respond', callId, ok: false, result: errorMessage(err) });
    }
  }
};
