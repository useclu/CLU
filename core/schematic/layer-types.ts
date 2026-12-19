/** Persisted layer metadata, independent of the interface. */
export type LayerGroup = {
    id: string;
    name: string;
    members: string[];
};
export type LayerState = {
    groups: LayerGroup[];
    locked: string[];
    hidden: string[];
};
