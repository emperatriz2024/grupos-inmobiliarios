const ACCENTS = {á:'a',é:'e',í:'i',ó:'o',ú:'u',ü:'u',ñ:'n'};

export function normSmart(s='') {
  return String(s).toLowerCase()
    .replace(/[áéíóúüñ]/g, c => ACCENTS[c] || c)
    .replace(/[^\p{L}\p{N}$%+.\-\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SEARCH_ALIAS = [
  [/\b(?:town\s*house|townhouse|townhause|town\s*home|townhome|th)\b/g, 'townhouse'],
  [/\b(?:apto|aptos|apartamentos|apartamento)\b/g, 'apartamento'],
  [/\b(?:quintas?|viviendas?|chalets?|casas?)\b/g, 'casa'],
  [/\b(?:pent\s*house|penthouse|ph)\b/g, 'penthouse'],
  [/\b(?:galpones|galpon)\b/g, 'galpon'],
  [/\b(?:terrenos|terreno|parcelas|parcela)\b/g, 'terreno'],
  [/\b(?:oficinas|oficina)\b/g, 'oficina'],
  [/\b(?:anexos|anexo)\b/g, 'anexo']
];

export function canonSmart(s='') {
  let x = normSmart(s);
  for (const [rx, v] of SEARCH_ALIAS) x = x.replace(rx, v);
  return x.replace(/\s+/g, ' ').trim();
}

export function editDistance1(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return d + (i < a.length || j < b.length ? 1 : 0) <= 1;
}

const NUMBER_WORDS = {
  un: '1', una: '1', uno: '1',
  dos: '2', tres: '3', cuatro: '4', cinco: '5',
  seis: '6', siete: '7', ocho: '8', nueve: '9', diez: '10'
};

const STOP_WORDS = new Set([
  'a','al','con','de','del','e','el','en','la','las','lo','los','o','para','por','que','se','sin','su','sus','u','un','una','unas','unos','y',
  'mi','mis','me','te','le','nos','este','esta','estos','estas','ese','esa','como','mas','muy','hay','tiene','tenga','cuenta',
  'busco','buscando','quiero','necesito','solicito','solicitando','cliente','propiedad','propiedades','inmueble','inmuebles','opcion','opciones',
  'ubicado','ubicada','ubicados','ubicadas','sector','zona','urb','urbanizacion','residencial','residencias','res','resd','conjunto','cerrado',
  'edificio','edif','torre','municipio','estado','carabobo','ciudad','decirte','tipo','maximo','minimo','hasta','desde','entre','menos','precio','presupuesto','dolares','usd','ref'
]);

const PHRASE_PREFIXES = new Set([
  'san','santa','el','la','los','las','monte','lomas','valle','valles','villa','villas','parque','altos','colinas','terrazas','brisas','campo','ciudad','pueblo','agua','flor','piedras','sabana','mini','ciudadela','casco'
]);

const TYPE_RULES = [
  [/\b(?:apartamento|apartamentos|apto|aptos)\b/g, 'Apartamento', 'apartamento'],
  [/\b(?:town\s*house|townhouse|townhause|town\s*home|townhome|th)\b/g, 'Townhouse', 'townhouse'],
  [/\b(?:pent\s*house|penthouse|ph)\b/g, 'Penthouse', 'penthouse'],
  [/\b(?:local\s+comercial|locales\s+comerciales|locales|local)\b/g, 'Local comercial', 'local'],
  [/\b(?:casas?|quintas?|viviendas?|chalets?)\b/g, 'Casa', 'casa'],
  [/\b(?:terrenos?|parcelas?|lotes?)\b/g, 'Terreno', 'terreno'],
  [/\b(?:oficinas?)\b/g, 'Oficina', 'oficina'],
  [/\b(?:galpones|galpon)\b/g, 'Galpón', 'galpon'],
  [/\b(?:anexos?)\b/g, 'Anexo', 'anexo']
];

function parseMoneyToken(raw='') {
  const s = String(raw).toLowerCase().trim();
  const kMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*k$/);
  if (kMatch) {
    const val = Number(kMatch[1].replace(',', '.')) * 1000;
    return Number.isFinite(val) && val > 0 ? Math.round(val) : null;
  }
  const digits = s.replace(/\D/g, '');
  if (!digits) return null;
  const val = Number(digits);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function replaceSpanishNumbers(text) {
  return text.replace(
    /\b(un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b(?=\s*(?:hab(?:itaciones?|s)?|cuartos?|alcobas?|dormitorios?|banos?|puestos?|estac(?:ionamientos?)?)\b)/g,
    (_, w) => NUMBER_WORDS[w] || w
  );
}

function extractLocationPhrases(rawClean) {
  const words = rawClean.split(' ').filter(Boolean);
  const phrases = [];
  const seen = new Set();
  for (let i = 0; i < words.length - 1; i++) {
    const a = words[i], b = words[i + 1];
    if (PHRASE_PREFIXES.has(a) && !STOP_WORDS.has(b) && b.length >= 3 && !/^\d+$/.test(b)) {
      const phrase = `${a} ${b}`;
      if (!seen.has(phrase)) { seen.add(phrase); phrases.push(phrase); }
      // Also capture 3-word names like "lomas del este", "pueblo de san", "altos de guataparo"
      if (i + 2 < words.length && (b === 'de' || b === 'del') && !STOP_WORDS.has(words[i + 2]) && words[i + 2].length >= 3) {
        const tri = `${a} ${b} ${words[i + 2]}`;
        if (!seen.has(tri)) { seen.add(tri); phrases.push(tri); }
      }
    }
  }
  return phrases;
}

export function normalizeResidenceFilter(raw='') {
  const n = normSmart(raw);
  if (!n) return '';
  const stripped = n
    .replace(/^(?:conjunto(?:\s+residencial|\s+cerrado)?|residencias?|residencial|resd\.?|res\.?|edificio|edif\.?|torre|urbanizacion|urb\.?)\s+/g, '')
    .trim();
  return stripped.length >= 2 ? stripped : n;
}

export function parseSmartQuery(raw='') {
  const original = String(raw || '').trim();
  if (!original) {
    return {
      raw: '', operation: null, property_type: null, property_type_canon: null,
      min_bedrooms: null, min_bathrooms: null, min_parking: null,
      min_price: null, max_price: null, features: {},
      tokens: [], phrases: [], chips: [], hasStructured: false
    };
  }

  let work = replaceSpanishNumbers(normSmart(original));
  const phrases = extractLocationPhrases(work);

  let operation = null;
  if (/\b(?:alquiler|alquilo|alquila|alquilar|arrendar|arriendo|renta|canon)\b/.test(work)) {
    operation = 'Alquiler';
    work = work.replace(/\b(?:en\s+)?(?:alquiler|alquilo|alquila|alquilar|arrendar|arriendo|renta|canon)\b/g, ' ');
  } else if (/\b(?:venta|vendo|vende|comprar|compra)\b/.test(work)) {
    operation = 'Venta';
    work = work.replace(/\b(?:en\s+)?(?:venta|vendo|vende|comprar|compra)\b/g, ' ');
  }

  let property_type = null;
  let property_type_canon = null;
  for (const [rx, label, canon] of TYPE_RULES) {
    if (rx.test(work)) {
      property_type = label;
      property_type_canon = canon;
      work = work.replace(rx, ' ');
      break;
    }
  }

  let min_bedrooms = null;
  work = work.replace(/\b(\d{1,2})\s*(?:hab(?:itaciones?|s)?|cuartos?|alcobas?|dormitorios?|h)\b/g, (m, n) => {
    const val = Number(n);
    if (val >= 1 && val <= 12 && min_bedrooms == null) { min_bedrooms = val; return ' '; }
    return m;
  });

  let min_bathrooms = null;
  work = work.replace(/\b(\d{1,2})\s*(?:banos?|b)\b/g, (m, n) => {
    const val = Number(n);
    if (val >= 1 && val <= 12 && min_bathrooms == null) { min_bathrooms = val; return ' '; }
    return m;
  });

  let min_parking = null;
  work = work.replace(/\b(\d{1,2})\s*(?:puestos?(?:\s+de\s+estac(?:ionamiento)?)?|estac(?:ionamientos?)?|pe)\b/g, (m, n) => {
    const val = Number(n);
    if (val >= 1 && val <= 12 && min_parking == null) { min_parking = val; return ' '; }
    return m;
  });

  let min_price = null;
  let max_price = null;
  const priceToken = '(?:\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d+)?\\s*k|\\d{3,7})';
  work = work.replace(new RegExp(`\\bentre\\s*\\$?\\s*(${priceToken})\\s*(?:y|a|-)\\s*\\$?\\s*(${priceToken})\\b`, 'g'), (m, a, b) => {
    const va = parseMoneyToken(a), vb = parseMoneyToken(b);
    if (va && vb) { min_price = Math.min(va, vb); max_price = Math.max(va, vb); return ' '; }
    return m;
  });
  work = work.replace(new RegExp(`\\b(?:hasta|max(?:imo|ima)?|menos\\s+de|tope|presupuesto)\\s*(?:de\\s+)?\\$?\\s*(${priceToken})\\b`, 'g'), (m, a) => {
    const v = parseMoneyToken(a);
    if (v && max_price == null) { max_price = v; return ' '; }
    return m;
  });
  work = work.replace(new RegExp(`\\b(?:desde|min(?:imo|ima)?|mas\\s+de)\\s*(?:de\\s+)?\\$?\\s*(${priceToken})\\b`, 'g'), (m, a) => {
    const v = parseMoneyToken(a);
    if (v && min_price == null) { min_price = v; return ' '; }
    return m;
  });

  const features = {};
  if (/\bplanta\s*(?:100\s*%?|total)\b/.test(work)) {
    features.planta_100 = true;
    work = work.replace(/\bplanta\s*(?:100\s*%?|total)\b/g, ' ');
  } else if (/\bplanta\s+electrica\b/.test(work)) {
    features.planta_electrica = true;
    work = work.replace(/\bplanta\s+electrica\b/g, ' ');
  } else if (/\bplanta\b(?!\s*(?:baja|alta)\b)/.test(work)) {
    features.planta_electrica = true;
    work = work.replace(/\bplanta\b(?!\s*(?:baja|alta)\b)/g, ' ');
  }
  if (/\bpozo\b(?!\s*septico\b)/.test(work)) {
    features.pozo = true;
    work = work.replace(/\bpozo\b(?!\s*septico\b)/g, ' ');
  }
  if (/\btanque\b/.test(work)) {
    features.tanque = true;
    work = work.replace(/\btanque\b/g, ' ');
  }
  if (/\bamoblad[oa]s?\b/.test(work)) {
    features.amoblado = true;
    work = work.replace(/\bamoblad[oa]s?\b/g, ' ');
  }
  if (/\bfinanciamientos?\b|\bfinanciad[oa]s?\b/.test(work)) {
    features.financiamiento = true;
    work = work.replace(/\bfinanciamientos?\b|\bfinanciad[oa]s?\b/g, ' ');
  }
  if (/\bpiscinas?\b/.test(work)) {
    features.piscina = true;
    work = work.replace(/\bpiscinas?\b/g, ' ');
  }

  const cleaned = canonSmart(work);
  const rawTokens = cleaned.split(' ').filter(Boolean);
  const tokens = [];
  const seenTok = new Set();
  for (const t of rawTokens) {
    if (STOP_WORDS.has(t)) continue;
    if (t.length < 2 && !/^\d+$/.test(t)) continue;
    if (!seenTok.has(t)) { seenTok.add(t); tokens.push(t); }
  }

  const hasStructured = Boolean(
    operation || property_type || min_bedrooms || min_bathrooms || min_parking ||
    min_price || max_price || Object.keys(features).length
  );

  // If removing stop words left nothing and nothing structured was extracted, keep original normalized tokens.
  if (!tokens.length && !hasStructured) {
    for (const t of canonSmart(original).split(' ').filter(Boolean)) {
      if (!seenTok.has(t)) { seenTok.add(t); tokens.push(t); }
    }
  }

  const activePhrases = phrases.filter(ph => {
    const pWords = ph.split(' ').filter(w => !STOP_WORDS.has(w));
    return pWords.length > 0 && pWords.every(w => seenTok.has(w));
  });

  const chips = [];
  if (operation) chips.push(operation);
  if (property_type) chips.push(property_type);
  if (min_bedrooms) chips.push(`${min_bedrooms}+ hab`);
  if (min_bathrooms) chips.push(`${min_bathrooms}+ baños`);
  if (min_parking) chips.push(`${min_parking}+ puestos`);
  if (min_price && max_price) chips.push(`$${min_price.toLocaleString('es-VE')}–$${max_price.toLocaleString('es-VE')}`);
  else if (max_price) chips.push(`≤ $${max_price.toLocaleString('es-VE')}`);
  else if (min_price) chips.push(`≥ $${min_price.toLocaleString('es-VE')}`);
  const featureLabels = {
    planta_100: 'Planta 100%', planta_electrica: 'Planta', pozo: 'Pozo',
    tanque: 'Tanque', amoblado: 'Amoblado', financiamiento: 'Financiamiento', piscina: 'Piscina'
  };
  for (const [k, label] of Object.entries(featureLabels)) if (features[k]) chips.push(label);
  const coveredByPhrases = new Set();
  for (const ph of activePhrases) {
    chips.push(`“${ph}”`);
    for (const w of ph.split(' ')) coveredByPhrases.add(w);
  }
  const extraTokens = tokens.filter(t => !coveredByPhrases.has(t));
  if (extraTokens.length) chips.push(`“${extraTokens.join(' ')}”`);

  return {
    raw: original, operation, property_type, property_type_canon,
    min_bedrooms, min_bathrooms, min_parking, min_price, max_price,
    features, tokens, phrases: activePhrases, chips, hasStructured
  };
}

function matchesNumberMention(target, minVal, kind) {
  const rx = kind === 'bedrooms'
    ? /\b(\d{1,2})\s*(?:hab(?:itaciones?|s)?|cuartos?|alcobas?|dormitorios?|h)\b/g
    : kind === 'bathrooms'
      ? /\b(\d{1,2})\s*(?:banos?|b)\b/g
      : /\b(\d{1,2})\s*(?:puestos?|estac(?:ionamientos?)?|pe)\b/g;
  for (const m of target.matchAll(rx)) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n >= minVal) return true;
  }
  return false;
}

const FEATURE_TEXT_HINT = {
  planta_100: 'planta 100',
  planta_electrica: 'planta',
  pozo: 'pozo',
  tanque: 'tanque',
  amoblado: 'amoblad',
  financiamiento: 'financia',
  piscina: 'piscina'
};

export function matchesSmartQuery(p, parsed, target, words, explicitFilters={}) {
  if (!parsed || !parsed.raw) return true;

  // 1. Inferred operation (only if user didn't pick an explicit operation filter)
  if (parsed.operation && !explicitFilters.operation) {
    if (p.operation) {
      if (p.operation !== parsed.operation) return false;
    } else if (!target.includes(parsed.operation.toLowerCase())) {
      return false;
    }
  }

  // 2. Inferred property type (only if user didn't pick explicit property_types)
  const explicitTypes = Array.isArray(explicitFilters.property_types) ? explicitFilters.property_types.filter(Boolean) : [];
  if (parsed.property_type && !explicitTypes.length) {
    if (p.property_type) {
      if (p.property_type !== parsed.property_type) return false;
    } else if (!target.includes(parsed.property_type_canon || parsed.property_type.toLowerCase())) {
      return false;
    }
  }

  // 3. Inferred numeric constraints (bedrooms, bathrooms, parking)
  if (parsed.min_bedrooms && !Number(explicitFilters.bedrooms || 0)) {
    if (p.bedrooms != null && Number(p.bedrooms) > 0) {
      if (Number(p.bedrooms) < parsed.min_bedrooms) return false;
    } else if (!matchesNumberMention(target, parsed.min_bedrooms, 'bedrooms')) {
      return false;
    }
  }
  if (parsed.min_bathrooms && !Number(explicitFilters.bathrooms || 0)) {
    if (p.bathrooms != null && Number(p.bathrooms) > 0) {
      if (Number(p.bathrooms) < parsed.min_bathrooms) return false;
    } else if (!matchesNumberMention(target, parsed.min_bathrooms, 'bathrooms')) {
      return false;
    }
  }
  if (parsed.min_parking && !Number(explicitFilters.parking || 0)) {
    if (p.parking != null && Number(p.parking) > 0) {
      if (Number(p.parking) < parsed.min_parking) return false;
    } else if (!matchesNumberMention(target, parsed.min_parking, 'parking')) {
      return false;
    }
  }

  // 4. Inferred price bounds
  if (parsed.min_price && !Number(explicitFilters.min_price || 0)) {
    if (!p.price_usd || Number(p.price_usd) < parsed.min_price) return false;
  }
  if (parsed.max_price && !Number(explicitFilters.max_price || 0)) {
    if (!p.price_usd || Number(p.price_usd) > parsed.max_price) return false;
  }

  // 5. Inferred features
  for (const key of Object.keys(parsed.features || {})) {
    if (explicitFilters[key]) continue;
    if (p[key]) continue;
    const hint = FEATURE_TEXT_HINT[key];
    if (!hint || !target.includes(hint)) return false;
  }

  // 6. Remaining free-text tokens (with fuzzy 1-edit tolerance on words >= 5 chars)
  for (const t of parsed.tokens || []) {
    if (target.includes(t)) continue;
    if (t.length >= 5 && words.some(w => w.length >= 4 && editDistance1(t, w))) continue;
    return false;
  }

  return true;
}

export function scoreSearchRecord(p, preparedFilters={}) {
  const parsed = preparedFilters.smartQuery;
  let score = 0;

  if (parsed && parsed.raw) {
    const res = p.normalizedResidence || '';
    const loc = p.normalizedLocation || '';
    const target = p.normalizedSearchText || '';

    for (const ph of parsed.phrases || []) {
      if (res && res.includes(ph)) score += 65;
      else if (loc && loc.includes(ph)) score += 45;
      else if (target.includes(ph)) score += 28;
    }
    for (const t of parsed.tokens || []) {
      if (res && res.includes(t)) score += 30;
      else if (loc && loc.includes(t)) score += 20;
      else if (target.includes(t)) score += 10;
    }
    if (parsed.property_type && p.property_type === parsed.property_type) score += 18;
    if (parsed.operation && p.operation === parsed.operation) score += 12;
    if (parsed.min_bedrooms && Number(p.bedrooms) === parsed.min_bedrooms) score += 18;
    else if (parsed.min_bedrooms && Number(p.bedrooms) > parsed.min_bedrooms) score += 8;
    if (parsed.min_bathrooms && Number(p.bathrooms) === parsed.min_bathrooms) score += 8;
    if (parsed.min_parking && Number(p.parking) === parsed.min_parking) score += 6;
  }

  const days = p.timestamp && preparedFilters.today
    ? Math.floor((preparedFilters.today - p.day) / 86400000)
    : 9999;
  if (days >= 0 && days <= 7) score += 14;
  else if (days <= 20) score += 9;
  else if (days <= 30) score += 4;
  if (p.hasPhone) score += 5;
  return score;
}
