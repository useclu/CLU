import test from 'node:test'
import assert from 'node:assert/strict'
import {deflateSync,inflateSync} from 'node:zlib'
import {exportPdfBytes} from '../core/export-pdf.ts'
import {readFileSync} from 'node:fs'
test('PDF export embeds unaltered RGB pixels and correct object offsets',()=>{
 const rgb=Buffer.from([255,0,0,0,255,0,0,0,255,255,255,255])
 const compressed=deflateSync(rgb)
 const pdf=Buffer.from(exportPdfBytes(2,2,compressed,'FlateDecode'))
 const body=pdf.toString('latin1')
 const xref=Number(body.match(/startxref\n(\d+)/)[1])
 assert.equal(body.slice(xref,xref+4),'xref')
 const entries=body.slice(xref).split('\n').slice(3,8)
 entries.forEach((entry,i)=>assert.equal(body.slice(Number(entry.slice(0,10)),Number(entry.slice(0,10))+7),`${i+1} 0 obj`))
 const image=body.indexOf('stream\n',body.indexOf('4 0 obj'))+7
 assert.deepEqual(inflateSync(pdf.subarray(image,image+compressed.length)),rgb)
 assert.match(body,/\/Width 2 \/Height 2/)
 assert.throws(()=>exportPdfBytes(0,2,compressed,'FlateDecode'))
})
test('fresh workspace creates a real tab rather than retaining an unknown active id',()=>{
 const ui=readFileSync(new URL('../src/workspace/ClassicWorkspace.vue',import.meta.url),'utf8')
 assert.match(ui,/recoverOpenProjects\(data.openIds[^\n]+\.filter\(id=>!!entryFor\(id\)\)/)
})
import {boundedExportScale} from '../core/export-presentation.ts'
test('long plans can use a wider canvas within the same 16-million-pixel budget',()=>{
 const size=boundedExportScale(12000,1500,16384,16384)
 assert.ok(size.width>8192)
 assert.ok(size.width<=16384)
 assert.ok(size.width*size.height<=16000000)
})
test('off-line segments retain their separate renderer and do not require fare-zone rail IDs',()=>{
 const ui=readFileSync(new URL('../components/editor/parts/elements/sections/children/Branch.vue',import.meta.url),'utf8')
 const off=ui.slice(ui.indexOf('v-if="offLineSegments.length > 0"'))
 assert.doesNotMatch(off.slice(0,off.indexOf('</svg>')),/segment.lineIds/)
})
