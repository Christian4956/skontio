/**
 * Alle eingebauten Geschäfte. `kinds` sind die Hauptkategorien, für die man dort einkauft:
 * Danach richtet sich, welche Geschäfte bei einem Produkt zuerst angeboten werden.
 * `common` = der Name ist zugleich ein normales Wort und wird auf Bons nicht von allein erkannt.
 */
const FOOD = ['lebensmittel', 'drogerie'];
const DRUG = ['drogerie', 'gesundheit', 'kinder', 'lebensmittel'];
const DIY = ['wohnen'];
const FASHION = ['kleidung'];
const TECH = ['elektronik', 'medien'];
const HOME = ['wohnen'];
const FUEL = ['mobilitaet'];
const EVERYTHING = ['elektronik', 'kleidung', 'wohnen', 'medien', 'kinder', 'buero', 'freizeit', 'tier', 'mobilitaet', 'gesundheit', 'drogerie'];

const group = (label, stores) => ({ label, stores: stores.map(([id, name, kinds, common = false]) => ({ id, name, kinds, common, custom: false })) });

export const STORE_GROUPS = [
  group('Supermärkte', [
    ['rewe', 'REWE', FOOD], ['edeka', 'EDEKA', FOOD], ['lidl', 'Lidl', FOOD], ['aldi-sued', 'ALDI Süd', FOOD],
    ['aldi-nord', 'ALDI Nord', FOOD], ['kaufland', 'Kaufland', FOOD], ['netto', 'Netto', FOOD], ['penny', 'Penny', FOOD],
    ['norma', 'Norma', FOOD], ['globus', 'Globus', FOOD], ['tegut', 'tegut…', FOOD], ['denns', 'denns BioMarkt', FOOD],
    ['alnatura', 'Alnatura', FOOD], ['famila', 'famila', FOOD], ['hit', 'HIT', FOOD, true], ['metro', 'METRO', FOOD, true],
    ['getraenke-hoffmann', 'Getränke Hoffmann', ['lebensmittel']], ['trinkgut', 'trinkgut', ['lebensmittel']]
  ]),
  group('Drogerie & Apotheke', [
    ['dm', 'dm', DRUG], ['rossmann', 'Rossmann', DRUG], ['mueller', 'Müller', [...DRUG, 'medien', 'buero']],
    ['budni', 'BUDNI', DRUG], ['douglas', 'Douglas', ['drogerie']], ['apotheke', 'Apotheke', ['gesundheit', 'drogerie'], true],
    ['shop-apotheke', 'Shop Apotheke', ['gesundheit', 'drogerie']], ['docmorris', 'DocMorris', ['gesundheit', 'drogerie']]
  ]),
  group('Technik', [
    ['mediamarkt', 'MediaMarkt', TECH], ['saturn', 'Saturn', TECH], ['expert', 'expert', TECH, true], ['euronics', 'EURONICS', TECH],
    ['conrad', 'Conrad', ['elektronik']], ['apple', 'Apple', ['elektronik'], true], ['notebooksbilliger', 'notebooksbilliger', ['elektronik']],
    ['gamestop', 'GameStop', TECH]
  ]),
  group('Kleidung & Schuhe', [
    ['hm', 'H&M', FASHION], ['ca', 'C&A', FASHION], ['zara', 'ZARA', FASHION], ['primark', 'Primark', FASHION], ['kik', 'KiK', FASHION],
    ['takko', 'Takko', FASHION], ['nkd', 'NKD', FASHION], ['ernstings-family', "Ernsting's family", ['kleidung', 'kinder']],
    ['uniqlo', 'UNIQLO', FASHION], ['tk-maxx', 'TK Maxx', ['kleidung', 'wohnen']], ['peek-cloppenburg', 'Peek & Cloppenburg', FASHION],
    ['new-yorker', 'New Yorker', FASHION], ['deichmann', 'Deichmann', FASHION], ['snipes', 'SNIPES', FASHION],
    ['foot-locker', 'Foot Locker', FASHION], ['zalando', 'Zalando', FASHION], ['about-you', 'ABOUT YOU', FASHION]
  ]),
  group('Wohnen & Baumarkt', [
    ['ikea', 'IKEA', HOME], ['obi', 'OBI', DIY], ['bauhaus', 'BAUHAUS', DIY], ['hornbach', 'HORNBACH', DIY], ['toom', 'toom', DIY],
    ['hagebau', 'hagebaumarkt', DIY], ['raiffeisen', 'Raiffeisen-Markt', ['wohnen', 'tier']], ['dehner', 'Dehner', ['wohnen', 'tier']],
    ['jysk', 'JYSK', HOME], ['poco', 'POCO', HOME], ['roller', 'ROLLER', HOME, true], ['xxxlutz', 'XXXLutz', HOME],
    ['hoeffner', 'Höffner', HOME], ['segmueller', 'Segmüller', HOME], ['depot', 'DEPOT', HOME, true]
  ]),
  group('Alles Mögliche', [
    ['action', 'Action', EVERYTHING, true], ['tedi', 'TEDi', EVERYTHING], ['woolworth', 'Woolworth', EVERYTHING],
    ['galeria', 'GALERIA', EVERYTHING], ['tchibo', 'Tchibo', ['lebensmittel', 'wohnen', 'kleidung', 'elektronik']],
    ['amazon', 'Amazon', EVERYTHING], ['ebay', 'eBay', EVERYTHING], ['kleinanzeigen', 'Kleinanzeigen', EVERYTHING, true],
    ['otto', 'OTTO', EVERYTHING, true], ['temu', 'Temu', EVERYTHING], ['shein', 'SHEIN', FASHION]
  ]),
  group('Auto & Tanken', [
    ['aral', 'Aral', FUEL], ['shell', 'Shell', FUEL], ['esso', 'Esso', FUEL], ['jet', 'JET', FUEL, true], ['total', 'TotalEnergies', FUEL],
    ['star', 'star', FUEL, true], ['agip', 'Agip / Eni', FUEL], ['atu', 'A.T.U', FUEL], ['bahn', 'Deutsche Bahn', FUEL]
  ]),
  group('Freizeit, Bücher & Kinder', [
    ['decathlon', 'DECATHLON', ['freizeit', 'kleidung']], ['intersport', 'INTERSPORT', ['freizeit', 'kleidung']],
    ['sportscheck', 'SportScheck', ['freizeit', 'kleidung']], ['thalia', 'Thalia', ['medien', 'buero', 'kinder']],
    ['hugendubel', 'Hugendubel', ['medien', 'buero']], ['smyths', 'Smyths Toys', ['kinder', 'medien']],
    ['babyone', 'BabyOne', ['kinder']], ['mcpaper', 'McPaper', ['buero']], ['staples', 'Staples', ['buero', 'elektronik'], true]
  ]),
  group('Haustier', [
    ['fressnapf', 'Fressnapf', ['tier']], ['futterhaus', 'DAS FUTTERHAUS', ['tier']], ['zooplus', 'zooplus', ['tier']]
  ])
];

export const DEFAULT_STORES = STORE_GROUPS.flatMap((g) => g.stores);

/** Teilt Geschäfte in Gruppen: erst Lieblinge und eigene, dann was zur Kategorie passt, dann der Rest. */
export function groupStores(stores, categoryId = '') {
  const mine = stores.filter((s) => s.isFavorite || s.custom);
  const rest = stores.filter((s) => !mine.includes(s));
  const fits = categoryId ? rest.filter((s) => s.kinds?.includes(categoryId)) : [];
  // Wer nur eine Sache verkauft, passt besser als wer alles führt
  fits.sort((a, b) => Number(a.kinds.length > 6) - Number(b.kinds.length > 6)
    || a.kinds.indexOf(categoryId) - b.kinds.indexOf(categoryId));
  const others = STORE_GROUPS
    .map((g) => ({ label: g.label, stores: rest.filter((s) => !fits.includes(s) && g.stores.some((x) => x.id === s.id)) }));
  return [
    { label: 'Deine Geschäfte', stores: mine, kind: 'mine' },
    { label: 'Passt dazu', stores: fits, kind: 'fits' },
    ...others
  ].filter((g) => g.stores.length);
}
