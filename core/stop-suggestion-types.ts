export type StopSuggestionMode =
  | 'METRO'
  | 'RER'
  | 'TRAIN'
  | 'TRAM'

export type StopSuggestionService = {
  mode: StopSuggestionMode
  index: string
  walk: boolean
  served: boolean
}

export type StopSuggestion = {
  id: string
  name: string
  aliases: string[]
  services: StopSuggestionService[]
  source: 'CLU'
}

