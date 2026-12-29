import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSmartQuery, normalizeResidenceFilter, scoreSearchRecord} from '../smart-search.js';
import {createSearchRecord, matchesSearchRecord, prepareFilters} from '../search-index.js';
import {matchesFilters} from '../search-utils.js?v=0786';
import {processChatText} from '../engine.js';
import {processZipDemandMessages} from '../ingestion/demand-processing.js';
import {evaluateDemandProperty, matchDemandsToProperties, OpportunityEngine} from '../core/radar/demand-engine.js';
import {resolveLocationRecord, SEED_LOCATION_CATALOG} from '../location-catalog.js';

const daysAgoIso = d => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);

test('búsqueda natural: "apartamento en San Diego de tres habitaciones en el Residencial San Francisco"', () => {
  const query = 'apartamento en San Diego de tres habitaciones en el Residencial San Francisco';
  const parsed = parseSmartQuery(query);
  assert.equal(parsed.property_type, 'Apartamento');
  assert.equal(parsed.min_bedrooms, 3);
  assert.ok(parsed.phrases.includes('san diego'));
  assert.ok(parsed.phrases.includes('san francisco'));
  assert.ok(!parsed.tokens.includes('en') && !parsed.tokens.includes('de') && !parsed.tokens.includes('residencial'));

  const aptoExacto = {
    id: 'p1', operation: 'Venta', property_type: 'Apartamento',
    municipality_id: 'mun_san-diego', municipality: 'San Diego',
    zone_id: 'zone_san-francisco-de-cupira_san-diego', zone: 'San Francisco de Cúpira',
    residence: 'Res. San Francisco', price_usd: 38000, bedrooms: 3, bathrooms: 2, parking: 1,
    phone: '04141234567', date_iso: daysAgoIso(3), time: '10:00',
    text: 'Apto en venta Res. San Francisco, San Diego. 3H 2B 1P. Excelente precio $38.000.'
  };
  const apto2Hab = { ...aptoExacto, id: 'p2', bedrooms: 2, text: 'Apto Res. San Francisco, San Diego. 2H 2B.' };
  const casaSanFrancisco = { ...aptoExacto, id: 'p3', property_type: 'Casa', text: 'Casa en venta Res. San Francisco, San Diego 3H.' };
  const aptoViejo = { ...aptoExacto, id: 'p4', date_iso: daysAgoIso(25) };
  const aptoOtroConjunto = {
    ...aptoExacto, id: 'p5', residence: 'Res. Los Jarales', zone: 'Los Jarales',
    text: 'Apartamento en San Diego, 3 habitaciones, cerca de San Francisco.'
  };

  const rows = [aptoExacto, apto2Hab, casaSanFrancisco, aptoViejo, aptoOtroConjunto];
  const filter = { q: query, max_age_days: '20' };
  const prepared = prepareFilters(filter);
  const indexed = rows.map(createSearchRecord);

  const workerIds = indexed.filter(r => matchesSearchRecord(r, prepared)).map(r => r.id);
  const legacyIds = rows.filter(r => matchesFilters(r, filter)).map(r => r.id);

  assert.deepEqual(workerIds, ['p1', 'p5']);
  assert.deepEqual(workerIds, legacyIds);

  // Relevance ranking puts exact complex match (p1) strictly ahead of generic text mention (p5)
  const s1 = scoreSearchRecord(indexed[0], prepared);
  const s5 = scoreSearchRecord(indexed[4], prepared);
  assert.ok(s1 > s5, `Expected exact residence score ${s1} > ${s5}`);
});

test('búsqueda natural interpreta precio, baños, planta 100%, y no confunde planta baja con planta eléctrica', () => {
  const q1 = parseSmartQuery('alquiler townhouse hasta 80k con dos baños y planta 100% en Mañongo');
  assert.equal(q1.operation, 'Alquiler');
  assert.equal(q1.property_type, 'Townhouse');
  assert.equal(q1.max_price, 80000);
  assert.equal(q1.min_bathrooms, 2);
  assert.equal(q1.features.planta_100, true);
  assert.ok(q1.tokens.includes('manongo'));

  const q2 = parseSmartQuery('apartamento planta baja Valencia');
  assert.equal(q2.property_type, 'Apartamento');
  assert.equal(q2.features.planta_electrica, undefined);
  assert.ok(q2.tokens.includes('planta') && q2.tokens.includes('baja') && q2.tokens.includes('valencia'));

  assert.equal(normalizeResidenceFilter('Residencial San Francisco'), 'san francisco');
  assert.equal(normalizeResidenceFilter('Torre Terramar'), 'terramar');
});

test('solicitud de agente en grupo WhatsApp cruza con captación propia (OWN) con vigencia de 20 días', () => {
  const today = new Date();
  const chatDate = `${today.getMonth() + 1}/${today.getDate()}/${String(today.getFullYear()).slice(-2)}`;
  const chat = `[${chatDate}, 10:15:00 a. m.] Carlos Broker: Busco urgente apartamento en San Diego de tres habitaciones hasta $45.000 para cliente con dinero en mano`;
  const processed = processChatText(chat, 'Inmobiliarios Carabobo', { maxAgeDays: 60, now: today.getTime(), locationCatalog: SEED_LOCATION_CATALOG });
  assert.equal(processed.demand_messages.length, 1);

  const resolveTerritory = text => {
    const r = resolveLocationRecord(text, SEED_LOCATION_CATALOG);
    return {
      id: r.zone_id || r.municipality_id,
      territory_ids: r.zone_id ? [r.zone_id] : [],
      municipality_ids: r.municipality_id ? [r.municipality_id] : [],
      query: [r.zone, r.municipality].filter(Boolean).join(', ')
    };
  };

  const demands = processZipDemandMessages(processed.demand_messages, { resolveTerritory, activeDays: 20 });
  assert.equal(demands.length, 1);
  assert.equal(demands[0].min_bedrooms, 3);
  assert.equal(demands[0].max_price, 45000);
  assert.deepEqual(demands[0].municipality_ids, ['mun_san-diego']);
  assert.equal(demands[0].group_name, 'Inmobiliarios Carabobo');

  const myOwnListing = {
    id: 'master_own_1', ownership_scope: 'OWN', status: 'ACTIVE',
    operation: 'Venta', property_type: 'Apartamento',
    municipality_id: 'mun_san-diego', zone_id: 'zone_el-remanso_san-diego',
    residence: 'Res. San Francisco', price_usd: 42000, bedrooms: 3,
    last_seen_at: today.toISOString()
  };
  const otherMarketListing = { ...myOwnListing, id: 'master_market_1', ownership_scope: 'MARKET' };

  const evalOwn = evaluateDemandProperty(demands[0], myOwnListing, { now: today.getTime() + 15 * 86400000 });
  assert.equal(evalOwn.classification, 'EXACT');

  const candidates = matchDemandsToProperties(demands, [myOwnListing, otherMarketListing], { now: today.getTime() });
  const engine = new OpportunityEngine({ clock: () => today.getTime() });
  const reconciled = engine.reconcile(candidates, demands);

  assert.equal(reconciled.opportunities.length, 1);
  assert.equal(reconciled.opportunities[0].opportunity_type, 'BROKER_OWN_LISTING');
  assert.equal(reconciled.opportunities[0].property_id, 'master_own_1');
});
