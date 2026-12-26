/**
 * Suche, die auch andere Namen kennt: „Tassenkuchen“ findet „Ruf Glücklichmacher Schokolade“.
 * Die anderen Namen kommen aus der Produktdatenbank oder von dir („Meinst du eins davon?“).
 */
import { detectCategory } from './categories.js?v=73';
import { getProductsList, getSearchWords, saveSearchWords } from './db.js?v=73';
import { lookupSearchWords } from './openfoodfacts.js?v=73';

export const plain = (text) => String(text || '').toLowerCase()
  .replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c]);

const nameKey = (name) => `name:${plain(name).trim()}`;

/** Höchstens ein Buchstabe falsch, zu viel, zu wenig oder zwei vertauscht. */
function almost(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const rest = (s, n) => s.slice(i + n);
  return rest(a, 1) === rest(b, 1) || rest(a, 1) === rest(b, 0) || rest(a, 0) === rest(b, 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, 2) === rest(b, 2));
}

/** Liest alles einmal ein. Danach kosten viele Abfragen nichts mehr. */
export function createSearch(products = getProductsList()) {
  const words = getSearchWords();
  const codeOf = new Map(products.map((p) => [nameKey(p.name), p.barcode]));
  const cache = new Map();

  function known({ name, barcode }) {
    const key = barcode || nameKey(name);
    if (!cache.has(key)) {
      const online = words[barcode || codeOf.get(nameKey(name))] || {};
      const own = words[nameKey(name)]?.own || [];
      const alt = [...(online.names || []), ...own].join(' ');
      const fields = [name, alt, (online.cats || []).join(' ')].map(plain);
      cache.set(key, { alt, fields, joined: fields.map((f) => f.replace(/[^\p{L}\d]/gu, '')), tokens: fields.slice(0, 2).join(' ').split(/[^\p{L}\d]+/u) });
    }
    return cache.get(key);
  }

  /** 0 = steht im Namen, 1 = in einem anderen Namen, 2 = in der Warengruppe, -1 = passt nicht */
  function rank(item, typedWords) {
    const { fields, joined } = known(item);
    let worst = 0;
    for (const word of typedWords) {
      const at = fields.findIndex((f, i) => f.includes(word) || (word.length >= 5 && joined[i].includes(word)));
      if (at < 0) return -1;
      worst = Math.max(worst, at);
    }
    return worst;
  }

  return {
    /** Name samt anderer Namen, zum Vergleichen mit dem Einkaufszettel. */
    fullName: (item) => `${item.name} ${known(item).alt}`,

    /** Passende zuerst nach Name, dann nach anderen Namen. Findet sich nichts, zählt auch ein Tippfehler. */
    find(items, typed) {
      const typedWords = plain(typed).split(/[^\p{L}\d]+/u).filter(Boolean);
      if (!typedWords.length) return items;
      const hits = items.map((item) => ({ item, at: rank(item, typedWords) })).filter(({ at }) => at >= 0);
      if (hits.length) return hits.sort((a, b) => a.at - b.at).map(({ item }) => item);
      if (typedWords.some((word) => word.length < 5)) return [];
      return items.filter((item) => typedWords.every((word) => known(item).tokens.some((t) => t.length >= 4 && almost(word, t))));
    },

    /** Nichts gefunden: Was aus demselben Regal kommt, könnte gemeint sein. */
    guess(items, typed, max = 5) {
      if (plain(typed).trim().length < 4) return [];
      const shelf = detectCategory({ name: typed });
      if (!shelf.matched) return [];
      const sameMain = items.filter((it) => it.categoryId === shelf.categoryId);
      const sameSub = sameMain.filter((it) => it.subcategoryId === shelf.subcategoryId);
      return [...new Set([...sameSub, ...sameMain])].slice(0, max);
    }
  };
}

/** „Damit meine ich dieses Produkt.“ Liefert eine Funktion, die es wieder vergisst. */
export function learnWord(name, typed) {
  const word = typed.trim().slice(0, 60);
  const key = nameKey(name);
  const map = getSearchWords();
  const before = map[key]?.own || [];
  if (!word || before.some((w) => plain(w) === plain(word))) return () => {};
  saveSearchWords({ ...map, [key]: { own: [...before, word].slice(-12) } });
  return () => {
    const now = getSearchWords();
    if (before.length) now[key] = { own: before };
    else delete now[key];
    saveSearchWords(now);
  };
}

let running = false;

/** Fragt für früher gespeicherte Produkte einmal nach den anderen Namen, langsam und nur mit der Barcode-Nummer. */
export async function fetchMissingWords() {
  if (running || navigator.onLine === false) return;
  running = true;
  try {
    const known = getSearchWords();
    const open = getProductsList().filter((p) => /^\d{8,14}$/.test(p.barcode) && !/^97[89]/.test(p.barcode) && !known[p.barcode]);
    for (const { barcode } of open.slice(0, 40)) {
      if (!(await lookupSearchWords(barcode))) break;
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  } finally {
    running = false;
  }
}
