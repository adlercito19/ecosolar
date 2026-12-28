/**
 * Cliente HTTP "educado": se identifica, respeta robots.txt, espacia las consultas y
 * limita tamaño y tiempo de cada respuesta.
 */
import { parseRobots, type RobotsRules } from './robots';

export const USER_AGENT = 'SistemaSolar-Catalogo/0.1 (importador de precios de proveedores)';
export const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

export type FetchFn = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal; redirect?: 'manual' | 'follow' }) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  /** Cuerpo en streaming (fetch: ReadableStream; Node: iterable asíncrono). Si falta, se usa text(). */
  body?: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array> | null;
  text(): Promise<string>;
}>;

/**
 * Lee el cuerpo en streaming y corta (cancela la descarga) en cuanto supera `maxBytes`, sin
 * acumular respuestas enormes en memoria.
 */
/** Descarta el cuerpo sin leerlo (cierra la conexión). */
export async function discardBody(res: Awaited<ReturnType<FetchFn>>): Promise<void> {
  const body = res.body;
  if (!body) return;
  try {
    if (typeof (body as ReadableStream<Uint8Array>).getReader === 'function') await (body as ReadableStream<Uint8Array>).cancel();
    else await (body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]().return?.();
  } catch {
    /* ya cerrado */
  }
}

export async function readBodyLimited(res: Awaited<ReturnType<FetchFn>>, maxBytes: number): Promise<string> {
  const body = res.body;
  if (!body) {
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new WebImportError('Respuesta demasiado grande');
    return text;
  }
  const parts: Uint8Array[] = [];
  let total = 0;
  const add = (chunk: Uint8Array) => {
    total += chunk.byteLength;
    if (total > maxBytes) return false;
    parts.push(chunk);
    return true;
  };
  if (typeof (body as ReadableStream<Uint8Array>).getReader === 'function') {
    const reader = (body as ReadableStream<Uint8Array>).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!add(value)) {
        await reader.cancel().catch(() => undefined);
        throw new WebImportError('Respuesta demasiado grande');
      }
    }
  } else {
    const it = (body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]();
    for (;;) {
      const { done, value } = await it.next();
      if (done) break;
      if (!add(value)) {
        await it.return?.().catch(() => undefined);
        throw new WebImportError('Respuesta demasiado grande');
      }
    }
  }
  return Buffer.concat(parts).toString('utf8');
}

export class WebImportError extends Error {}

export interface ClientOptions {
  fetchFn?: FetchFn;
  /** Solo para pruebas locales: permite localhost y redes privadas. */
  allowPrivateHosts?: boolean;
  /** Pausa entre consultas al mismo sitio [ms]. */
  delayMs?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export class PoliteClient {
  private robots?: RobotsRules;
  private lastRequest = 0;
  readonly origin: string;
  private readonly fetchFn: FetchFn;
  private readonly delayMs: number;
  private readonly timeoutMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(baseUrl: string, opts: ClientOptions = {}) {
    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch {
      throw new WebImportError('Dirección web inválida');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new WebImportError('La dirección debe ser http(s)');
    if (!opts.allowPrivateHosts && isPrivateHost(url.hostname)) {
      throw new WebImportError('No se permiten direcciones internas o locales');
    }
    this.origin = url.origin;
    this.fetchFn = opts.fetchFn ?? (globalThis.fetch as unknown as FetchFn);
    this.delayMs = opts.delayMs ?? 2000;
    this.timeoutMs = opts.timeoutMs ?? 30000;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /**
   * Lee robots.txt una vez (RFC 9309): 2xx → sus reglas; 4xx → todo permitido;
   * 5xx o sin conexión → NO se continúa (podría estar prohibido y no lo sabemos).
   */
  async loadRobots(): Promise<RobotsRules> {
    if (this.robots) return this.robots;
    let res: { status: number; body: string };
    try {
      res = await this.raw('/robots.txt', MAX_ROBOTS_BYTES);
    } catch (e) {
      throw new WebImportError(`No se pudo leer robots.txt del sitio (${(e as Error).message}): no se continúa`);
    }
    if (res.status >= 500) throw new WebImportError(`robots.txt respondió ${res.status}: el sitio no está disponible, no se continúa`);
    this.robots = parseRobots(res.status >= 200 && res.status < 300 ? res.body : '', USER_AGENT);
    return this.robots;
  }

  /**
   * Consulta con pausa, tiempo máximo (que cubre también la descarga del cuerpo), límite de
   * tamaño y redirecciones solo dentro del mismo sitio.
   */
  private async raw(path: string, maxBytes = MAX_RESPONSE_BYTES): Promise<{ status: number; body: string; headers: { get(name: string): string | null } }> {
    const wait = this.lastRequest + this.delayMs - Date.now();
    if (this.lastRequest && wait > 0) await this.sleep(wait);
    this.lastRequest = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      let url = this.origin + path;
      for (let hop = 0; ; hop++) {
        const res = await this.fetchFn(url, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json, text/html;q=0.9' },
          signal: controller.signal,
          redirect: 'manual',
        });
        if (res.status >= 300 && res.status < 400) {
          await discardBody(res);
          const loc = res.headers.get('location');
          if (!loc || hop >= 3) throw new WebImportError('Demasiadas redirecciones');
          const next = new URL(loc, url);
          const origin = new URL(this.origin);
          if (!sameSite(next.hostname, origin.hostname) || (next.protocol !== 'https:' && next.protocol !== 'http:')) {
            throw new WebImportError(`El sitio redirige a otro dominio (${next.hostname}): no se sigue`);
          }
          // Solo el mismo puerto del sitio (443 en https) y sin bajar de https a http.
          if (next.port !== origin.port || (origin.protocol === 'https:' && next.protocol !== 'https:')) {
            throw new WebImportError('El sitio redirige a otro puerto o protocolo: no se sigue');
          }
          url = next.href;
          continue;
        }
        const declared = Number(res.headers.get('content-length') ?? NaN);
        if (Number.isFinite(declared) && declared > maxBytes) {
          await discardBody(res);
          throw new WebImportError('Respuesta demasiado grande');
        }
        const body = await readBodyLimited(res, maxBytes);
        return { status: res.status, body, headers: res.headers };
      }
    } catch (e) {
      if (e instanceof WebImportError) throw e;
      if (controller.signal.aborted) throw new WebImportError('El sitio tardó demasiado en responder');
      throw new WebImportError(`Error de conexión: ${(e as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  /** GET respetando robots.txt (ruta con consulta incluida); devuelve el texto y las cabeceras. */
  async get(path: string): Promise<{ status: number; body: string; headers: { get(name: string): string | null } }> {
    const robots = await this.loadRobots();
    if (!robots.isAllowed(path)) {
      throw new WebImportError(`El sitio no permite consultar ${path.split('?')[0]} (robots.txt)`);
    }
    return this.raw(path);
  }
}

export const MAX_ROBOTS_BYTES = 512 * 1024;

/** Mismo sitio: igual, o solo difiere en "www.". */
function sameSite(a: string, b: string): boolean {
  const n = (h: string) => h.toLowerCase().replace(/^www\./, '');
  return n(a) === n(b);
}

/** localhost, redes privadas, enlace local, metadatos de nube y dominios internos. */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return h.includes(':');
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}
