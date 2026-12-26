import { useEffect, useRef, useState } from 'react';
import { getLanguageOption } from './languages';
import { CORE_UI_STRINGS, INSTANT_EN_DICT } from './i18nCore';

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'TEXTAREA',
  'SVG',
  'PATH',
]);

const TRANSLATED_ATTRS = ['placeholder', 'title', 'aria-label'] as const;
const MAX_CACHE_ENTRIES = 2500;
const CACHE_KEY_PREFIX = 'csc_i18n_cache_v3_';
const RETRY_COOLDOWN_MS = 15_000;
const CLIENT_BATCH_SIZE = 80;
const CLIENT_CONCURRENCY = 3;

const originalTextMap = new WeakMap<Text, string>();
const lastWrittenTextMap = new WeakMap<Text, string>();
const originalAttrMap = new WeakMap<Element, Partial<Record<string, string>>>();
const lastWrittenAttrMap = new WeakMap<Element, Partial<Record<string, string>>>();
const originalTitleRef = { value: '' };
const lastWrittenTitleRef = { value: '' };

const memoryCache = new Map<string, Map<string, string>>();
const preloadStartedForLang = new Set<string>();

function getCache(lang: string): Map<string, string> {
  let map = memoryCache.get(lang);
  if (!map) {
    map = new Map<string, string>();
    // Seed English instantly for 0ms switching across every core UI label
    if (lang === 'en') {
      Object.entries(INSTANT_EN_DICT).forEach(([k, v]) => {
        map!.set(k, v);
      });
    }
    try {
      const raw = window.localStorage.getItem(`${CACHE_KEY_PREFIX}${lang}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        Object.entries(parsed).forEach(([k, v]) => {
          if (typeof v === 'string' && v.trim()) {
            map!.set(k, v);
          }
        });
      }
    } catch {
      // Ignore invalid or unavailable cache
    }
    memoryCache.set(lang, map);
  }
  return map;
}

function persistCache(lang: string, cache: Map<string, string>): void {
  try {
    const obj: Record<string, string> = {};
    let count = 0;
    for (const [k, v] of cache.entries()) {
      obj[k] = v;
      count += 1;
      if (count >= MAX_CACHE_ENTRIES) break;
    }
    window.localStorage.setItem(`${CACHE_KEY_PREFIX}${lang}`, JSON.stringify(obj));
  } catch {
    // Ignore storage quota errors
  }
}

function isInsideSkippedElement(node: Node): boolean {
  let el: Element | null =
    node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  while (el) {
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.getAttribute('data-no-translate') === 'true') return true;
    if (el.getAttribute('translate') === 'no') return true;
    el = el.parentElement;
  }
  return false;
}

function shouldSkipText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 2) return true;
  if (/^[\d\s.,:/\-+%()Rp$€£¥#·•|—–]+$/i.test(trimmed)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^(INV|KWT|ORD|EMP|LOG|CSC|BRG|PO)[\/\-]?\d[\w\/\-]*$/i.test(trimmed)) return true;
  if (/^PT\.?\s+CAKRAWALA\s+SUPPLAY\s+CHAIN$/i.test(trimmed)) return true;
  return false;
}

function collectTextNodes(root: Node): Text[] {
  const result: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    if (!isInsideSkippedElement(textNode)) {
      const val = textNode.nodeValue || '';
      if (val.trim().length >= 2) {
        result.push(textNode);
      }
    }
    current = walker.nextNode();
  }
  return result;
}

function collectAttrElements(root: ParentNode): Element[] {
  const selector = TRANSLATED_ATTRS.map((a) => `[${a}]`).join(',');
  const nodes = Array.from(root.querySelectorAll(selector));
  if (root instanceof Element && TRANSLATED_ATTRS.some((a) => root.hasAttribute(a))) {
    nodes.unshift(root);
  }
  return nodes.filter((el) => !isInsideSkippedElement(el));
}

function collectButtonInputs(root: ParentNode): HTMLInputElement[] {
  return Array.from(root.querySelectorAll('input[type="button"], input[type="submit"]')).filter(
    (el): el is HTMLInputElement => el instanceof HTMLInputElement && !isInsideSkippedElement(el)
  );
}

function restoreAllOriginalText(): void {
  const textNodes = collectTextNodes(document.body);
  for (const node of textNodes) {
    const orig = originalTextMap.get(node);
    if (orig !== undefined) {
      node.nodeValue = orig;
      lastWrittenTextMap.set(node, orig);
    }
  }
  const attrEls = collectAttrElements(document.body);
  for (const el of attrEls) {
    const origMap = originalAttrMap.get(el);
    if (!origMap) continue;
    for (const attr of TRANSLATED_ATTRS) {
      const origVal = origMap[attr];
      if (origVal !== undefined) {
        el.setAttribute(attr, origVal);
        const last = lastWrittenAttrMap.get(el) || {};
        last[attr] = origVal;
        lastWrittenAttrMap.set(el, last);
      }
    }
  }
  const btnInputs = collectButtonInputs(document.body);
  for (const el of btnInputs) {
    const origVal = originalAttrMap.get(el)?.value;
    if (origVal !== undefined) {
      el.value = origVal;
      const last = lastWrittenAttrMap.get(el) || {};
      last.value = origVal;
      lastWrittenAttrMap.set(el, last);
    }
  }
  if (originalTitleRef.value) {
    document.title = originalTitleRef.value;
    lastWrittenTitleRef.value = originalTitleRef.value;
  }
}

async function fetchTranslationChunk(
  lang: string,
  languageName: string,
  chunk: string[],
  signal?: AbortSignal
): Promise<{ map: Record<string, string>; confirmedSet: Set<string> | null } | null> {
  const res = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetLang: lang, languageName, texts: chunk }),
    signal,
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    translations?: Record<string, string>;
    translatedKeys?: string[];
  };
  return {
    map: data?.translations || {},
    confirmedSet: Array.isArray(data?.translatedKeys) ? new Set(data.translatedKeys) : null,
  };
}

export function useLiveWebsiteTranslation(lang: string): { isTranslating: boolean } {
  const [isTranslating, setIsTranslating] = useState(false);
  const activeLangRef = useRef(lang);
  const pendingTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const failedAtRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    activeLangRef.current = lang;
    failedAtRef.current.clear();
    const option = getLanguageOption(lang);
    document.documentElement.lang = option.code;
    document.documentElement.dir = option.dir === 'rtl' ? 'rtl' : 'ltr';

    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }

    if (lang === 'id') {
      setIsTranslating(false);
      restoreAllOriginalText();
      return;
    }

    const cache = getCache(lang);
    const languageName = `${option.name} (${option.nativeName})`;
    let isCancelled = false;
    let inFlight = false;
    let rerunRequested = false;

    const shouldFetchKey = (key: string): boolean => {
      const failedAt = failedAtRef.current.get(key);
      if (failedAt === undefined) return true;
      return Date.now() - failedAt > RETRY_COOLDOWN_MS;
    };

    const applyCacheToPending = (
      pendingTextNodes: Array<{
        node: Text;
        originalFull: string;
        trimmed: string;
        leading: string;
        trailing: string;
      }>,
      pendingAttrs: Array<{ el: Element; attr: string; trimmed: string }>,
      pendingButtons: Array<{ el: HTMLInputElement; trimmed: string }>
    ) => {
      for (const item of pendingTextNodes) {
        const tr = cache.get(item.trimmed);
        if (tr !== undefined && item.node.isConnected) {
          const currentOriginal = originalTextMap.get(item.node);
          if (currentOriginal === item.originalFull) {
            const nextVal = `${item.leading}${tr}${item.trailing}`;
            if (item.node.nodeValue !== nextVal) {
              item.node.nodeValue = nextVal;
            }
            lastWrittenTextMap.set(item.node, nextVal);
          }
        }
      }
      for (const item of pendingAttrs) {
        const tr = cache.get(item.trimmed);
        if (tr !== undefined && item.el.isConnected) {
          if (item.el.getAttribute(item.attr) !== tr) {
            item.el.setAttribute(item.attr, tr);
          }
          const last = lastWrittenAttrMap.get(item.el) || {};
          last[item.attr] = tr;
          lastWrittenAttrMap.set(item.el, last);
        }
      }
      for (const item of pendingButtons) {
        const tr = cache.get(item.trimmed);
        if (tr !== undefined && item.el.isConnected) {
          if (item.el.value !== tr) {
            item.el.value = tr;
          }
          const last = lastWrittenAttrMap.get(item.el) || {};
          last.value = tr;
          lastWrittenAttrMap.set(item.el, last);
        }
      }
      if (originalTitleRef.value) {
        const trTitle = cache.get(originalTitleRef.value);
        if (trTitle !== undefined) {
          document.title = trTitle;
          lastWrittenTitleRef.value = trTitle;
        }
      }
    };

    const preloadCoreStringsInBackground = async () => {
      if (preloadStartedForLang.has(lang) || isCancelled || activeLangRef.current !== lang) return;
      const missingCore = CORE_UI_STRINGS.filter(
        (s) => !shouldSkipText(s) && !cache.has(s) && shouldFetchKey(s)
      );
      if (missingCore.length === 0) {
        preloadStartedForLang.add(lang);
        return;
      }

      const chunks: string[][] = [];
      for (let i = 0; i < missingCore.length; i += CLIENT_BATCH_SIZE) {
        chunks.push(missingCore.slice(i, i + CLIENT_BATCH_SIZE));
      }

      let updated = false;
      let allOk = true;
      for (let i = 0; i < chunks.length; i += CLIENT_CONCURRENCY) {
        if (isCancelled || activeLangRef.current !== lang) return;
        const group = chunks.slice(i, i + CLIENT_CONCURRENCY);
        const results = await Promise.allSettled(
          group.map((chunk) => fetchTranslationChunk(lang, languageName, chunk))
        );
        results.forEach((r, gIdx) => {
          if (r.status !== 'fulfilled' || !r.value) {
            allOk = false;
            const now = Date.now();
            group[gIdx].forEach((k) => failedAtRef.current.set(k, now));
            return;
          }
          const { map, confirmedSet } = r.value;
          Object.entries(map).forEach(([k, v]) => {
            if (typeof v !== 'string' || !v.trim()) return;
            const confirmed = confirmedSet ? confirmedSet.has(k) : v !== k;
            if (confirmed) {
              cache.set(k, v);
              failedAtRef.current.delete(k);
              updated = true;
            } else {
              failedAtRef.current.set(k, Date.now());
            }
          });
        });
      }
      if (updated) persistCache(lang, cache);
      if (allOk) preloadStartedForLang.add(lang);
    };

    const runTranslationPass = async () => {
      if (isCancelled || activeLangRef.current !== lang) return;
      if (inFlight) {
        rerunRequested = true;
        return;
      }

      const textNodes = collectTextNodes(document.body);
      const attrElements = collectAttrElements(document.body);
      const buttonInputs = collectButtonInputs(document.body);
      const stringsToFetch = new Set<string>();

      // Track document.title
      if (document.title && document.title !== lastWrittenTitleRef.value) {
        originalTitleRef.value = document.title;
      }
      if (originalTitleRef.value && !shouldSkipText(originalTitleRef.value)) {
        const cachedTitle = cache.get(originalTitleRef.value);
        if (cachedTitle !== undefined) {
          document.title = cachedTitle;
          lastWrittenTitleRef.value = cachedTitle;
        } else if (shouldFetchKey(originalTitleRef.value)) {
          stringsToFetch.add(originalTitleRef.value);
        }
      }

      const pendingTextNodes: Array<{
        node: Text;
        originalFull: string;
        trimmed: string;
        leading: string;
        trailing: string;
      }> = [];

      for (const node of textNodes) {
        const currentVal = node.nodeValue || '';
        const lastWritten = lastWrittenTextMap.get(node);
        let originalFull = originalTextMap.get(node);
        if (originalFull === undefined || (lastWritten !== undefined && currentVal !== lastWritten)) {
          originalFull = currentVal;
          originalTextMap.set(node, originalFull);
        }

        const trimmed = originalFull.trim();
        if (shouldSkipText(trimmed)) continue;

        const leading = originalFull.match(/^\s*/)?.[0] || '';
        const trailing = originalFull.match(/\s*$/)?.[0] || '';

        const cached = cache.get(trimmed);
        if (cached !== undefined) {
          const nextVal = `${leading}${cached}${trailing}`;
          if (node.nodeValue !== nextVal) {
            node.nodeValue = nextVal;
          }
          lastWrittenTextMap.set(node, nextVal);
        } else {
          pendingTextNodes.push({ node, originalFull, trimmed, leading, trailing });
          if (shouldFetchKey(trimmed)) {
            stringsToFetch.add(trimmed);
          }
        }
      }

      const pendingAttrs: Array<{ el: Element; attr: string; trimmed: string }> = [];
      for (const el of attrElements) {
        const origRecord = originalAttrMap.get(el) || {};
        const lastRecord = lastWrittenAttrMap.get(el) || {};
        for (const attr of TRANSLATED_ATTRS) {
          const currentAttr = el.getAttribute(attr);
          if (!currentAttr) continue;
          let origAttr = origRecord[attr];
          if (origAttr === undefined || (lastRecord[attr] !== undefined && currentAttr !== lastRecord[attr])) {
            origAttr = currentAttr;
            origRecord[attr] = origAttr;
          }
          const trimmed = origAttr.trim();
          if (shouldSkipText(trimmed)) continue;

          const cached = cache.get(trimmed);
          if (cached !== undefined) {
            if (el.getAttribute(attr) !== cached) {
              el.setAttribute(attr, cached);
            }
            lastRecord[attr] = cached;
          } else {
            pendingAttrs.push({ el, attr, trimmed });
            if (shouldFetchKey(trimmed)) {
              stringsToFetch.add(trimmed);
            }
          }
        }
        originalAttrMap.set(el, origRecord);
        lastWrittenAttrMap.set(el, lastRecord);
      }

      const pendingButtons: Array<{ el: HTMLInputElement; trimmed: string }> = [];
      for (const el of buttonInputs) {
        const origRecord = originalAttrMap.get(el) || {};
        const lastRecord = lastWrittenAttrMap.get(el) || {};
        const currentVal = el.value;
        if (!currentVal) continue;
        let origVal = origRecord.value;
        if (origVal === undefined || (lastRecord.value !== undefined && currentVal !== lastRecord.value)) {
          origVal = currentVal;
          origRecord.value = origVal;
        }
        const trimmed = origVal.trim();
        if (!shouldSkipText(trimmed)) {
          const cached = cache.get(trimmed);
          if (cached !== undefined) {
            if (el.value !== cached) el.value = cached;
            lastRecord.value = cached;
          } else {
            pendingButtons.push({ el, trimmed });
            if (shouldFetchKey(trimmed)) stringsToFetch.add(trimmed);
          }
        }
        originalAttrMap.set(el, origRecord);
        lastWrittenAttrMap.set(el, lastRecord);
      }

      if (stringsToFetch.size === 0) {
        if (!isCancelled) setIsTranslating(false);
        void preloadCoreStringsInBackground();
        return;
      }

      inFlight = true;
      const controller = new AbortController();
      abortRef.current = controller;
      setIsTranslating(true);

      const allStrings = Array.from(stringsToFetch);
      const chunks: string[][] = [];
      for (let i = 0; i < allStrings.length; i += CLIENT_BATCH_SIZE) {
        chunks.push(allStrings.slice(i, i + CLIENT_BATCH_SIZE));
      }

      let cacheUpdated = false;
      try {
        for (let i = 0; i < chunks.length; i += CLIENT_CONCURRENCY) {
          if (isCancelled || activeLangRef.current !== lang) return;
          const group = chunks.slice(i, i + CLIENT_CONCURRENCY);
          const groupResults = await Promise.allSettled(
            group.map((chunk) =>
              fetchTranslationChunk(lang, languageName, chunk, controller.signal)
            )
          );
          groupResults.forEach((res, gIdx) => {
            if (res.status !== 'fulfilled' || !res.value) {
              const now = Date.now();
              group[gIdx].forEach((k) => failedAtRef.current.set(k, now));
              return;
            }
            const { map, confirmedSet } = res.value;
            Object.entries(map).forEach(([k, v]) => {
              if (typeof v !== 'string' || !v.trim()) return;
              const confirmed = confirmedSet ? confirmedSet.has(k) : v !== k;
              if (confirmed) {
                cache.set(k, v);
                failedAtRef.current.delete(k);
                cacheUpdated = true;
              } else {
                failedAtRef.current.set(k, Date.now());
              }
            });
          });
          // Apply translated group immediately so the screen updates progressively
          applyCacheToPending(pendingTextNodes, pendingAttrs, pendingButtons);
          observer?.takeRecords();
        }
        if (cacheUpdated) {
          persistCache(lang, cache);
        }
      } catch {
        // Abort or transient network error — keep app responsive
      } finally {
        inFlight = false;
        if (!isCancelled && activeLangRef.current === lang) {
          setIsTranslating(false);
          if (rerunRequested) {
            rerunRequested = false;
            pendingTimerRef.current = window.setTimeout(() => {
              void runTranslationPass();
            }, 40);
          } else {
            // Silently warm up all other menus/modals in background so future clicks are 0ms
            void preloadCoreStringsInBackground();
          }
        }
      }
    };

    // Immediate translation pass
    let observer: MutationObserver | null = null;
    void runTranslationPass();

    // Snappy 40ms debounce for tab switches, modals, dropdowns, and dynamic tables
    observer = new MutationObserver(() => {
      if (isCancelled || activeLangRef.current !== lang) return;
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
      }
      pendingTimerRef.current = window.setTimeout(() => {
        void runTranslationPass();
      }, 40);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      isCancelled = true;
      observer.disconnect();
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, [lang]);

  return { isTranslating };
}
