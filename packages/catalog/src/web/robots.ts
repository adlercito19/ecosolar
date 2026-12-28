/**
 * Lectura de robots.txt: permisos de rastreo y señales de uso de contenido por IA
 * (Content-Signal). El importador las respeta siempre.
 */

export interface RobotsRules {
  /** ¿Puede nuestro agente consultar esta ruta? */
  isAllowed(path: string): boolean;
  /** Señales declaradas por el sitio (p. ej. { search: 'yes', 'ai-train': 'no' }). */
  contentSignals: Record<string, string>;
  /** El sitio bloquea agentes de IA conocidos → no usar extracción con IA. */
  blocksAiAgents: boolean;
  sitemaps: string[];
}

/** Límite de reglas (un robots.txt enorme no debe bloquear el proceso). */
const MAX_RULES = 2000;

const AI_AGENTS = ['claudebot', 'claude-web', 'anthropic-ai', 'gptbot', 'chatgpt-user', 'google-extended', 'ccbot', 'cohere-ai'];

interface Group {
  agents: string[];
  rules: Array<{ allow: boolean; pattern: string }>;
}

function parseGroups(text: string): { groups: Group[]; signals: Record<string, string>; sitemaps: string[] } {
  const groups: Group[] = [];
  const signals: Record<string, string> = Object.create(null) as Record<string, string>;
  const sitemaps: string[] = [];
  let current: Group | undefined;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (key === 'sitemap') sitemaps.push(value);
    else if (key === 'content-signal') {
      for (const part of value.split(',')) {
        const [k, v] = part.split('=').map((s) => s.trim().toLowerCase());
        if (k && v) signals[k] = v;
      }
    } else if ((key === 'allow' || key === 'disallow') && current) {
      if (groups.reduce((n, g) => n + g.rules.length, 0) >= MAX_RULES) continue;
      if (key === 'disallow' && value === '') continue; // "Disallow:" vacío = todo permitido
      current.rules.push({ allow: key === 'allow', pattern: value });
    }
  }
  return { groups, signals, sitemaps };
}

function patternToRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  return new RegExp('^' + body + (anchored ? '$' : ''));
}

/** Regla más específica (patrón más largo) gana; a igualdad, Allow gana (RFC 9309). */
function decide(rules: Group['rules'], path: string): boolean {
  let best: { allow: boolean; len: number } | undefined;
  for (const r of rules) {
    if (!patternToRegex(r.pattern).test(path)) continue;
    const len = r.pattern.length;
    if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len };
  }
  return best ? best.allow : true;
}

export function parseRobots(text: string, userAgent: string): RobotsRules {
  const { groups, signals, sitemaps } = parseGroups(text);
  const ua = userAgent.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a !== '*' && ua.includes(a)));
  const applicable = specific.length ? specific : groups.filter((g) => g.agents.includes('*'));
  const rules = applicable.flatMap((g) => g.rules);
  const blocksAiAgents = groups.some(
    (g) => g.agents.some((a) => AI_AGENTS.includes(a)) && g.rules.some((r) => !r.allow && r.pattern === '/'),
  );
  return {
    isAllowed: (path) => decide(rules, path),
    contentSignals: signals,
    blocksAiAgents: blocksAiAgents || signals['ai-input'] === 'no',
    sitemaps,
  };
}
