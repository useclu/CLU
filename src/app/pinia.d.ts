import 'pinia'
declare module 'pinia' {
  export interface DefineStoreOptionsBase<S, Store> {
    persist?: { storage?: Storage; serializer?: { serialize: (state: Record<string, any>) => string; deserialize: (value: string) => Record<string, any> } }
  }
}
