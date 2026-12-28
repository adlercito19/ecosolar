import type { Check, CheckStatus } from './types';

export function check(
  code: string,
  status: CheckStatus,
  message: string,
  extra: Omit<Check, 'code' | 'status' | 'message'> = {},
): Check {
  return { code, status, message, ...extra };
}

/** Verificación "valor ≤ límite" → ok, o el estado indicado si se excede. */
export function checkMax(
  code: string,
  label: string,
  value: number,
  limit: number,
  unit: string,
  onFail: CheckStatus = 'fail',
): Check {
  const ok = value <= limit + 1e-9;
  return check(
    code,
    ok ? 'ok' : onFail,
    `${label}: ${fmt(value)} ${unit} ${ok ? '≤' : '>'} ${fmt(limit)} ${unit}`,
    { value, limit, unit },
  );
}

/** Verificación "valor ≥ límite". */
export function checkMin(
  code: string,
  label: string,
  value: number,
  limit: number,
  unit: string,
  onFail: CheckStatus = 'fail',
): Check {
  const ok = value >= limit - 1e-9;
  return check(
    code,
    ok ? 'ok' : onFail,
    `${label}: ${fmt(value)} ${unit} ${ok ? '≥' : '<'} ${fmt(limit)} ${unit}`,
    { value, limit, unit },
  );
}

export function worstStatus(checks: readonly Check[]): CheckStatus {
  if (checks.some((c) => c.status === 'fail')) return 'fail';
  if (checks.some((c) => c.status === 'warn')) return 'warn';
  return 'ok';
}

export function fmt(n: number, decimals = 2): string {
  return Number.isFinite(n) ? Number(n.toFixed(decimals)).toString() : String(n);
}
