// Only explicitly allowed, bounded fields may cross the inventory/UI boundary.
export const SEARCH_TEXT_LIMIT=2048;
const FIELDS='id operation property_type municipality_id municipality zone_id zone zone_detected residence complex_id complex_detected price_usd area_m2 bedrooms bathrooms parking planta_100 planta_electrica pozo tanque amoblado financiamiento piscina phone resolved_phone sender group date date_iso date_order time first_seen_at last_seen_at appearances price_audit_version price_audit_status price_audited price_confidence study study_as_bedroom service_bedroom'.split(' ');
export function compactProperty(p={},textLimit=SEARCH_TEXT_LIMIT){
  const row={};
  for(const key of FIELDS)if(p[key]!==undefined)row[key]=typeof p[key]==='string'?p[key].slice(0,512):p[key];
  row.text=String(p.text||'').slice(0,textLimit);
  row.location_terms=(p.location_terms||[]).slice(0,24).map(x=>String(x).slice(0,96));
  row.zone_matches=(p.zone_matches||[]).slice(0,12).map(x=>({nombre:String(x.nombre||'').slice(0,96)}));
  if(!row.phone)row.phone=p.sources?.find(s=>s.phone)?.phone;
  return row;
}
