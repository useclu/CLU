import { findNativeSlot, subtreeIds, removeEmptyAttachedSections } from './nativeBranch.ts';
import { detachRemovedAnchors, stationFraction } from './freePath.ts';
import { freeBranchForItems } from './topology-lookup.ts';
import { flattenTopology, visibleTopologyRows } from '../classic/library.ts';
import { reorderStops } from './selection.ts';
export type LayerRow = ReturnType<typeof flattenTopology>[number];
import type { LayerGroup, LayerState } from './layer-types.ts'
export type { LayerGroup, LayerState } from './layer-types.ts'
export type LayerLine = {
    topology: any[];
    annotations?: any[];
    cluLayers?: LayerState;
};
export type LayerClipboard = {
    items: any[];
    kind: 'stop' | 'section' | 'annotation';
    groups: LayerGroup[];
};
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
export function metadata(line: LayerLine): LayerState {
    const m = line.cluLayers;
    const strings = (v: unknown): string[] => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0))] : [];
    const seen = new Set<string>();
    const groups = Array.isArray(m?.groups) ? m.groups.filter(g => g && typeof g.id === 'string' && g.id && !seen.has(g.id) && seen.add(g.id)).map(g => ({ id: g.id, name: typeof g.name === 'string' ? g.name : 'Groupe', members: strings(g.members).filter(id => id !== g.id) })) : [];
    return { groups, locked: strings(m?.locked), hidden: strings(m?.hidden) };
}
export function baseRows(line: LayerLine): LayerRow[] { return [...flattenTopology(line.topology), ...(line.annotations ?? []).map(a => ({ id: a.id, kind: 'annotation', name: String(a.$annotation?.text || a.text || a.name || 'Annotation'), depth: 0 }))]; }
function groupMap(line: LayerLine) { return new Map(metadata(line).groups.map(g => [g.id, g])); }
export function expandSelection(line: LayerLine, ids: readonly string[]): string[] { const groups = groupMap(line), seen = new Set<string>(), out: string[] = []; function visit(id: string) { if (seen.has(id))
    return; seen.add(id); const g = groups.get(id); if (g)
    g.members.forEach(visit);
else
    out.push(id); } ids.forEach(visit); return out; }
export function layerRows(line: LayerLine): LayerRow[] { const rows = baseRows(line), groups = groupMap(line), byId = new Map(rows.map(r => [r.id, r])), children = new Map<string, string[]>(), roots: string[] = [], stack: LayerRow[] = []; for (const r of rows) {
    while (stack.length && stack.at(-1)!.depth >= r.depth)
        stack.pop();
    const p = stack.at(-1);
    if (p) {
        const list = children.get(p.id) ?? [];
        list.push(r.id);
        children.set(p.id, list);
    }
    else
        roots.push(r.id);
    stack.push(r);
} const owner = new Map<string, string>(); for (const g of groups.values())
    for (const id of g.members)
        if (id !== g.id && !owner.has(id))
            owner.set(id, g.id); const result: LayerRow[] = [], seen = new Set<string>(); function emit(id: string, depth: number, forced = false) { if (seen.has(id) || (!forced && owner.has(id)))
    return; const g = groups.get(id), r = byId.get(id); if (!g && !r)
    return; seen.add(id); result.push(g ? { id, kind: 'group', name: g.name, depth } : { ...r!, depth }); for (const c of g?.members ?? children.get(id) ?? [])
    emit(c, depth + 1, !!g); } for (const id of roots)
    emit(id, 0); for (const id of groups.keys())
    emit(id, 0); for (const r of rows)
    emit(r.id, 0, true); return result; }
export function filteredRows(line: LayerLine, collapsed: ReadonlySet<string>, query: string) { const rows = layerRows(line), q = query.trim().toLocaleLowerCase(); if (!q)
    return visibleTopologyRows(rows, collapsed); const keep = new Set<string>(), stack: LayerRow[] = []; for (const r of rows) {
    while (stack.length && stack.at(-1)!.depth >= r.depth)
        stack.pop();
    if (r.name.toLocaleLowerCase().includes(q)) {
        keep.add(r.id);
        stack.forEach(p => keep.add(p.id));
    }
    stack.push(r);
} return rows.filter(r => keep.has(r.id)); }
function descendants(line: LayerLine, id: string): Set<string> { const slot = findNativeSlot(line.topology, id); return slot ? subtreeIds(slot.items[slot.index]) : new Set([id]); }
export function effectiveFlags(line: LayerLine, flag: 'locked' | 'hidden'): Set<string> { const result = new Set<string>(); for (const id of [...metadata(line)[flag], ...expandSelection(line, metadata(line)[flag])])
    for (const d of descendants(line, id))
        result.add(d); return result; }
export function protectedSelection(line: LayerLine, ids: readonly string[]): boolean { const locked = effectiveFlags(line, 'locked'); return [...ids, ...expandSelection(line, ids)].some(id => [...descendants(line, id)].some(d => locked.has(d))); }
function update(line: LayerLine, m: LayerState) { line.cluLayers = m; }
export function renameLayerGroup(line: LayerLine, id: string, name: string) { const m = metadata(line), n = name.trim(); if (!n || protectedSelection(line, [id]) || !m.groups.some(g => g.id === id))
    return false; update(line, { ...m, groups: m.groups.map(g => g.id === id ? { ...g, name: n } : g) }); return true; }
export function toggleFlag(line: LayerLine, ids: readonly string[], flag: 'locked' | 'hidden') { if (!ids.length)
    return false; const m = metadata(line), old = new Set(m[flag]), on = !ids.every(id => old.has(id)); for (const id of ids)
    on ? old.add(id) : old.delete(id); update(line, { ...m, [flag]: [...old] }); return true; }
export function groupLayers(line: LayerLine, ids: readonly string[], id = crypto.randomUUID()): boolean { const m = metadata(line), valid = new Set(layerRows(line).map(r => r.id)), members = [...new Set(ids)].filter(x => valid.has(x)); if (members.length < 2 || protectedSelection(line, members))
    return false; const chosen = new Set(members); for (const id of members)
    if (members.some(other => other !== id && descendants(line, other).has(id)))
        return false; for (const g of m.groups)
    if (chosen.has(g.id) && expandSelection(line, [g.id]).some(x => chosen.has(x)))
        return false; update(line, { ...m, groups: [...m.groups.map(g => ({ ...g, members: g.members.filter(x => !chosen.has(x)) })), { id, name: 'Groupe ' + (m.groups.length + 1), members }] }); return true; }
export function ungroupLayers(line: LayerLine, ids: readonly string[]) { const m = metadata(line), selected = new Set(ids), groups = groupMap(line); if (!ids.some(id => groups.has(id)) || protectedSelection(line, ids))
    return false; function unwrap(id: string, seen = new Set<string>()): string[] { if (seen.has(id))
    return []; if (!selected.has(id) || !groups.has(id))
    return [id]; seen.add(id); return groups.get(id)!.members.flatMap(x => unwrap(x, new Set(seen))); } update(line, { groups: m.groups.filter(g => !selected.has(g.id)).map(g => ({ ...g, members: g.members.flatMap(x => unwrap(x)) })), locked: m.locked.filter(id => !selected.has(id)), hidden: m.hidden.filter(id => !selected.has(id)) }); return true; }
function prune(line: LayerLine, removed: Set<string>) { if (!line.cluLayers)
    return; const m = metadata(line); update(line, { groups: m.groups.filter(g => !removed.has(g.id)).map(g => ({ ...g, members: g.members.filter(id => !removed.has(id)) })), hidden: m.hidden.filter(id => !removed.has(id)), locked: m.locked.filter(id => !removed.has(id)) }); }
export function removeLayers(line: LayerLine, ids: readonly string[]): Set<string> { const removed = new Set<string>(); if (protectedSelection(line, ids))
    return removed; for (const id of expandSelection(line, ids)) {
    const slot = findNativeSlot(line.topology, id);
    if (!slot) {
        const i = line.annotations?.findIndex(a => a.id === id) ?? -1;
        if (i >= 0) {
            line.annotations!.splice(i, 1);
            removed.add(id);
        }
        continue;
    }
    for (const d of subtreeIds(slot.items[slot.index]))
        removed.add(d);
    const path = freeBranchForItems(line.topology, slot.items)?.$branch.freePath;
    if (path)
        delete path.positions[id];
    slot.items.splice(slot.index, 1);
} const groups = groupMap(line); function removeGroup(id: string) { if (removed.has(id) || !groups.has(id))
    return; removed.add(id); groups.get(id)!.members.forEach(removeGroup); } ids.forEach(removeGroup); if (removed.size) {
    detachRemovedAnchors(line.topology, removed);
    removeEmptyAttachedSections(line.topology);
    prune(line, removed);
} return removed; }
export function pruneLayerMetadata(line: LayerLine) { if (!line.cluLayers)
    return; const m = metadata(line), valid = new Set([...baseRows(line).map(r => r.id), ...m.groups.map(g => g.id)]); const next = { groups: m.groups.map(g => ({ ...g, members: g.members.filter(id => valid.has(id)) })), locked: m.locked.filter(id => valid.has(id)), hidden: m.hidden.filter(id => valid.has(id)) }; if (JSON.stringify(next) !== JSON.stringify(line.cluLayers))
    update(line, next); }
export function sourceBranchId(line: LayerLine, ids: readonly string[]): string | undefined { const items = expandSelection(line, ids).map(id => findNativeSlot(line.topology, id)); if (!items.length || items.some(s => !s || s.items !== items[0]?.items || !('$stop' in s.items[s.index])))
    return; const target = items[0]!.items; for (const row of baseRows(line))
    if (row.kind === 'branch') {
        const slot = findNativeSlot(line.topology, row.id), b = slot?.items[slot.index];
        if (b && '$branch' in b && b.$branch.elements === target)
            return b.id;
    } }
function fractions(line: LayerLine, items: any[]) { const path = freeBranchForItems(line.topology, items)?.$branch.freePath; return path ? { path, values: items.map(e => stationFraction(path, items.map(v => v.id), e.id)) } : null; }
export function moveLayers(line: LayerLine, ids: readonly string[], before: string): boolean {
    const selected = expandSelection(line, ids), target = findNativeSlot(line.topology, before);
    if (!target || selected.includes(before) || protectedSelection(line, [...ids, before]))
        return false;
    const slots = selected.map(id => findNativeSlot(line.topology, id));
    if (!slots.length || slots.some(s => !s))
        return false;
    const source = slots[0]!.items;
    if (slots.some(s => s!.items !== source)) {
        const sections = line.topology, standalone = (s: any) => s?.$lineSection?.elements?.length === 1 && s.$lineSection.elements[0].$branch && !s.$lineSection.elements[0].$branch.freePath;
        const roots = selected.map(id => sections.find(s => standalone(s) && s.$lineSection.elements[0].id === id)), destRoot = sections.find(s => standalone(s) && s.$lineSection.elements[0].id === before);
        if (!destRoot || roots.some(r => !r))
            return false;
        const chosen = new Set(roots);
        const moving = sections.filter(s => chosen.has(s));
        const rest = sections.filter(s => !chosen.has(s));
        rest.splice(rest.indexOf(destRoot), 0, ...moving);
        sections.splice(0, sections.length, ...rest);
        return true;
    }
    const moving = source.filter(e => selected.includes(e.id));
    if (moving.length !== selected.length)
        return false;
    const dest = target.items;
    if (moving.some(e => subtreeIds(e).has(before)))
        return false;
    if (source === dest) {
        if (moving.every(e => '$stop' in e)) {
            const p = fractions(line, source);
            if (!reorderStops(source, selected, before))
                return false;
            if (p)
                source.forEach((e, i) => p.path.positions[e.id] = p.values[i]);
            return true;
        } // Ordinary branches and structural connectors must not be reordered independently.
        if (!moving.every(e => '$branch' in e && e.$branch.freePath) || !('$branch' in dest[target.index]) || !(dest[target.index] as any).$branch.freePath)
            return false;
    }
    else if (!moving.every(e => '$stop' in e) || !('$stop' in dest[target.index])) {
        const sections = line.topology, from = sections.find(s => s.$lineSection.elements === source), to = sections.find(s => s.$lineSection.elements === dest);
        if (!from || !to || source.length !== 1 || dest.length !== 1 || moving.length !== 1 || !('$branch' in moving[0]) || !moving[0].$branch || moving[0].$branch.freePath || !('$branch' in dest[0]) || !dest[0].$branch || dest[0].$branch.freePath)
            return false;
        sections.splice(sections.indexOf(from), 1);
        sections.splice(sections.indexOf(to), 0, from);
        return true;
    }
    const oldSource = fractions(line, source), oldDest = source === dest ? null : fractions(line, dest), at = dest.findIndex(e => e.id === before);
    if (oldSource)
        source.forEach((e, i) => oldSource.path.positions[e.id] = oldSource.values[i]);
    if (oldDest) {
        dest.forEach((e, i) => oldDest.path.positions[e.id] = oldDest.values[i]);
        const a = oldDest.values[at - 1] ?? 0, b = oldDest.values[at] ?? 1;
        moving.forEach((e, i) => oldDest.path.positions[e.id] = a + (b - a) * (i + 1) / (moving.length + 1));
    }
    for (let i = source.length - 1; i >= 0; i--)
        if (selected.includes(source[i].id))
            source.splice(i, 1);
    dest.splice(dest.findIndex(e => e.id === before), 0, ...moving);
    if (oldSource && source !== dest)
        for (const e of moving)
            delete oldSource.path.positions[e.id];
    return true;
}
export function copyLayers(line: LayerLine, ids: readonly string[]): LayerClipboard | null { const chosen = new Set(expandSelection(line, ids)), selected = baseRows(line).filter(r => chosen.has(r.id)).map(r => r.id), objects = selected.map(id => findNativeSlot(line.topology, id)?.items.find(e => e.id === id) ?? line.annotations?.find(a => a.id === id)).filter(Boolean); const items = objects.filter(e => !objects.some(other => other !== e && subtreeIds(other).has(e.id))); if (!items.length)
    return null; const kind = items.every(e => '$stop' in e) ? 'stop' : items.every(e => '$branch' in e || '$fork' in e || '$parallelBranches' in e || '$loop' in e || '$verticalSegment' in e) ? 'section' : items.every(e => '$annotation' in e || !Object.keys(e).some(k => k.startsWith('$'))) ? 'annotation' : null; if (!kind || kind === 'section' && items.some(e => !('$branch' in e)) && !(items.some(e => '$branch' in e) && items.some(e => '$fork' in e) && items.some(e => '$parallelBranches' in e)))
    return null; const groups = groupMap(line), copiedGroups = new Set<string>(); function visitGroup(id: string) { if (copiedGroups.has(id) || !groups.has(id))
    return; copiedGroups.add(id); groups.get(id)!.members.forEach(visitGroup); } ids.forEach(visitGroup); return { items: copy(items), kind, groups: copy(metadata(line).groups.filter(g => copiedGroups.has(g.id))) }; }
function cloneItems(items: any[], idFactory: () => string) { const result = copy(items), map = new Map<string, string>(); function visit(v: any, fn: (o: any) => void) { if (!v || typeof v !== 'object')
    return; if (Array.isArray(v)) {
    v.forEach(e => visit(e, fn));
    return;
} fn(v); for (const [k, c] of Object.entries(v))
    if (k !== 'freePath' && k !== '$stop')
        visit(c, fn); } visit(result, o => { if (typeof o.id === 'string' && Object.keys(o).some(k => ['$branch', '$lineSection', '$stop', '$fork', '$parallelBranches', '$loop', '$oneWayLoop', '$verticalSegment', '$areaSeparator', '$spacer', '$annotation'].includes(k))) {
    const old = o.id;
    o.id = idFactory();
    map.set(old, o.id);
} }); function link(id: string) { if (!id)
    return undefined; const match = /^free-junction:([^:]+):(.+)$/.exec(id); return match ? map.has(match[1]) ? `free-junction:${map.get(match[1])}:${match[2]}` : undefined : map.get(id); } visit(result, o => { for (const k of ['forkId', 'parallelBranchesId', 'afterStopId'])
    if (typeof o[k] === 'string') {
        const id = map.get(o[k]);
        if (id)
            o[k] = id;
        else
            delete o[k];
    } if (map.has(o.lineId))
    o.lineId = map.get(o.lineId); const p = o.freePath; if (p) {
    p.positions = Object.fromEntries(Object.entries(p.positions ?? {}).flatMap(([id, f]) => map.has(id) ? [[map.get(id), f]] : []));
    if (p.placement) {
        p.placement = { startId: link(p.placement.startId), endId: link(p.placement.endId) };
        p.points = p.points.map((q: any) => ({ x: q.x + 32, y: q.y + 32 }));
    }
} }); return { result, map }; }
export function pasteLayers(line: LayerLine, clip: LayerClipboard, targetId?: string, idFactory = () => crypto.randomUUID()): string[] {
    if (!clip.items.length || targetId && protectedSelection(line, [targetId]))
        return [];
    const target = targetId ? findNativeSlot(line.topology, targetId) : undefined;
    const { result, map } = cloneItems(clip.items, idFactory);
    if (clip.kind === 'annotation') {
        for (const a of result) {
            if (![...map.values()].includes(a.id)) {
                const old = a.id;
                a.id = idFactory();
                map.set(old, a.id);
            }
            if (a.$annotation) {
                a.$annotation.offsetX = (a.$annotation.offsetX ?? 0) + 20;
                a.$annotation.offsetY = (a.$annotation.offsetY ?? 0) + 20;
            }
        }
        (line.annotations ??= []).push(...result);
    }
    else if (clip.kind === 'stop') {
        let item = target?.items[target.index];
        let items = item && '$branch' in item ? item.$branch.elements : target && item && '$stop' in item ? target.items : undefined;
        if (!targetId && !items) {
            const branches = baseRows(line).filter(r => r.kind === 'branch');
            if (branches.length === 1) {
                const s = findNativeSlot(line.topology, branches[0].id)!;
                item = s.items[s.index];
                if ('$branch' in item && !effectiveFlags(line, 'locked').has(item.id))
                    items = item.$branch.elements;
            }
            else if (!branches.length && !baseRows(line).some(r => r.kind !== 'annotation')) {
                if (!line.topology.length)
                    line.topology.push({ id: idFactory(), $lineSection: { elements: [] } });
                item = { id: idFactory(), $branch: { elements: [], elementSpacing: 0, marginLeft: 0, marginRight: 0, invertedElements: false } };
                line.topology[0].$lineSection.elements.push(item);
                items = item.$branch.elements;
            }
        }
        if (!items)
            return [];
        const index = item && '$stop' in item ? target!.index + 1 : items.length;
        const p = fractions(line, items);
        if (p) {
            const left = p.values[index - 1] ?? 0, right = p.values[index] ?? 1;
            items.forEach((e, i) => p.path.positions[e.id] = p.values[i]);
            result.forEach((e, i) => p.path.positions[e.id] = left + (right - left) * (i + 1) / (result.length + 1));
        }
        items.splice(index, 0, ...result);
    }
    else { // Only a self-contained branch or a connected structural sequence may be pasted.
        if (result.some(e => !('$branch' in e)) && !(result.some(e => '$branch' in e) && result.some(e => '$fork' in e) && result.some(e => '$parallelBranches' in e)))
            return [];
        if (result.every(e => e.$branch?.freePath?.placement)) {
            if (!line.topology.length)
                line.topology.push({ id: idFactory(), $lineSection: { elements: [] } });
            line.topology.at(-1).$lineSection.elements.push(...result);
        }
        else {
            const last = line.topology.at(-1);
            if (last && !last.$lineSection.elements.length)
                last.$lineSection.elements.push(...result);
            else
                line.topology.push({ id: idFactory(), $lineSection: { elements: result } });
        }
    }
    const ids = result.map(e => e.id);
    if (clip.groups.length) {
        const m = metadata(line);
        for (const g of clip.groups)
            map.set(g.id, idFactory());
        const groups = clip.groups.map(g => ({ id: map.get(g.id)!, name: g.name, members: g.members.flatMap(x => map.has(x) ? [map.get(x)!] : []) })).filter(g => g.members.length);
        update(line, { ...m, groups: [...m.groups, ...groups] });
    }
    return ids;
}
