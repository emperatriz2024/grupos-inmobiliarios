import {parseDemandRequest} from '../core/radar/demand-engine.js';

export function processZipDemandMessages(messages=[],{resolveTerritory=null,activeDays=20}={}){
  return messages.map(message=>parseDemandRequest({
    ...message,text:message.text,source_channel:'primary_number',
    timestamp:message.date_iso?`${message.date_iso}T${message.time||'12:00:00'}`:message.timestamp,
    source_id:message.source_id||message.messageId||`${message.date_iso||message.date}|${message.time||''}|${message.sender||''}`
  },{origin:'MARKET',sourceChannel:'primary_number',resolveTerritory,activeDays})).filter(Boolean);
}
