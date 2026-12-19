import test from 'node:test'
import assert from 'node:assert/strict'
import {defaultExportFrame,normalizeExportFrame,presentationDimensions,boundedExportScale,exportCrop,defaultExportTrim} from '../core/export-presentation.ts'
test('default export framing leaves original dimensions unchanged',()=>assert.deepEqual(presentationDimensions(1200,700,defaultExportFrame()),{width:1200,height:700,x:0,y:0,header:0,fill:'#ffffff'}))
test('margin and optional title reserve space without clipping content',()=>assert.deepEqual(presentationDimensions(500,300,{...defaultExportFrame(),margin:32,title:true,background:'transparent'}),{width:564,height:428,x:32,y:96,header:64,fill:'none'}))
test('normalize unsafe or malformed options',()=>assert.deepEqual(normalizeExportFrame({margin:9999,background:'invalid',color:'url(evil)',title:false}),{margin:160,background:'white',color:'#ffffff',title:false}))
test('custom background validated',()=>assert.equal(presentationDimensions(200,200,{...defaultExportFrame(),background:'custom',color:'#f9f2ec'}).fill,'#f9f2ec'))
test('bounded memory and dimensions on large export',()=>{const n=boundedExportScale(8000,8000,4);assert.ok(n.width*n.height<=16000000);assert.ok(n.limited);assert.ok(n.width<=8192)})
test('small exports preserve requested scale',()=>assert.deepEqual(boundedExportScale(1000,500,3),{scale:3,width:3000,height:1500,limited:false}))
test('invalid dimensions fail safely',()=>{assert.throws(()=>boundedExportScale(0,500,3));assert.throws(()=>presentationDimensions(Infinity,500,defaultExportFrame()))})

test('custom export crop retains requested rectangle without changing source',()=>{assert.deepEqual(exportCrop(1000,500,{left:10,right:20,top:20,bottom:10}),{x:100,y:100,width:700,height:350});assert.deepEqual(exportCrop(1000,500,defaultExportTrim()),{x:0,y:0,width:1000,height:500});assert.throws(()=>exportCrop(100,100,{left:90,right:90,top:0,bottom:0}),/invalid-export-crop/)})
