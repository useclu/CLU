import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeStopSuggestionText as normalize, searchStopSuggestions, stopSuggestionsCatalog } from '../utils/stopSuggestionsCatalog.ts'

// Independent reference ranking, mirroring the validated behaviour of R1.
function reference(value, {currentMode=null,currentIndex=null,limit=6}={}) {
  const query=normalize(value)
  if(query.length<2)return []
  return stopSuggestionsCatalog.flatMap(suggestion=>{
    const score=Math.max(0,...[suggestion.name,...suggestion.aliases].map(normalize).map(text=>text===query?1000:text.startsWith(query)?800:text.split(' ').some(word=>word.startsWith(query))?600:text.includes(query)?400:0))
    if(!score)return []
    const bonus=currentMode&&currentIndex&&suggestion.services.some(s=>s.served&&s.mode===currentMode&&s.index===currentIndex)?250:0
    return [{suggestion,score:score+bonus-normalize(suggestion.name).length/1000}]
  }).sort((a,b)=>b.score-a.score||a.suggestion.name.localeCompare(b.suggestion.name,'fr')).slice(0,limit).map(x=>x.suggestion)
}

test('cached station search preserves prior ranking, accent matching and line priorities',()=>{
  const queries=['','a','gare','paris','église','chatelet','saint','orly','inconnuzzz',...stopSuggestionsCatalog.filter((_,i)=>i%13===0).map(s=>s.name)]
  for(const query of queries)for(const options of [{},{currentMode:'METRO',currentIndex:'1',limit:12},{currentMode:'RER',currentIndex:'C',limit:3}]){
    assert.deepEqual(searchStopSuggestions(query,options),reference(query,options),`${query} ${JSON.stringify(options)}`)
  }
})
