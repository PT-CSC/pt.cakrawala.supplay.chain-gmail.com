export function normalizeDocPrefix(raw: string | undefined, fallback: 'INV' | 'KWT'): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9/_-]/g, '')
    .replace(/\/+/g, '/')
    .replace(/^\/|\/$/g, '');
  return cleaned || fallback;
}

export function getDocPrefixWithDate(rawPrefix: string | undefined, fallback: 'INV' | 'KWT', dateStr: string): string {
  const prefix = normalizeDocPrefix(rawPrefix, fallback);
  const parts = String(dateStr || '').split('-');
  let yyyy: number;
  let mm: string;
  if (parts.length === 3 && /^\d{4}$/.test(parts[0]) && /^\d{2}$/.test(parts[1])) {
    yyyy = Number(parts[0]);
    mm = parts[1];
  } else {
    const now = new Date();
    yyyy = now.getFullYear();
    mm = String(now.getMonth() + 1).padStart(2, '0');
  }
  return `${prefix}/${yyyy}/${mm}/`;
}

export function formatSequence(seq: number | string): string {
  const digits = String(seq || '').replace(/\D/g, '');
  const n = Math.max(1, parseInt(digits || '1', 10));
  return String(n).padStart(4, '0');
}

export function getNextSequence(
  rawPrefix: string | undefined,
  fallback: 'INV' | 'KWT',
  dateStr: string,
  usedNumbers: string[]
): string {
  const pattern = getDocPrefixWithDate(rawPrefix, fallback, dateStr);
  const usedSet = new Set(usedNumbers.map((n) => String(n || '').trim().toUpperCase()));
  let maxSeq = 0;
  for (const val of usedNumbers) {
    const clean = String(val || '').trim().toUpperCase();
    if (clean.startsWith(pattern)) {
      const tail = clean.slice(pattern.length);
      const seq = parseInt(tail, 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  let nextSeq = maxSeq + 1;
  while (usedSet.has(`${pattern}${String(nextSeq).padStart(4, '0')}`)) {
    nextSeq += 1;
  }
  return String(nextSeq).padStart(4, '0');
}

export function getNextDocNumber(
  rawPrefix: string | undefined,
  dateStr: string,
  usedNumbers: string[],
  fallback: 'INV' | 'KWT' = 'INV'
): string {
  const pattern = getDocPrefixWithDate(rawPrefix, fallback, dateStr);
  const seq = getNextSequence(rawPrefix, fallback, dateStr, usedNumbers);
  return `${pattern}${seq}`;
}

export function isDocNumberUsed(value: string, usedNumbers: string[]): boolean {
  const clean = value.trim().toUpperCase();
  if (!clean) return false;
  return usedNumbers.some((n) => String(n || '').trim().toUpperCase() === clean);
}

/**
 * Generates a unique Order / Work ID formatted as `CSC` followed by 6 random digits
 * (e.g. `CSC482913`). Avoids collisions with any already-used Work IDs.
 */
export function generateRandomWorkId(usedWorkIds: string[] = []): string {
  const usedSet = new Set(
    usedWorkIds.map((w) => String(w || '').trim().toUpperCase()).filter(Boolean)
  );
  for (let attempt = 0; attempt < 50; attempt++) {
    let digits = '';
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      digits = String(buf[0] % 1_000_000).padStart(6, '0');
    } else {
      digits = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
    }
    const candidate = `CSC${digits}`;
    if (!usedSet.has(candidate)) return candidate;
  }
  return `CSC${String(Date.now()).slice(-6)}`;
}
