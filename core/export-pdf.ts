/** Builds a single-page PDF with an embedded lossless RGB or JPEG image. */
export function exportPdfBytes(width:number,height:number,data:Uint8Array,filter:'FlateDecode'|'DCTDecode'){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||!data.length)throw Error('invalid-pdf-image')
 const encoder=new TextEncoder(),chunks:Uint8Array[]=[],offsets=[0];let cursor=0
 const add=(value:string|Uint8Array)=>{const bytes=typeof value==='string'?encoder.encode(value):value;chunks.push(bytes);cursor+=bytes.length}
 const object=(n:number,body:string)=>{offsets[n]=cursor;add(n+' 0 obj\n'+body+'\nendobj\n')}
 const max=Math.max(width,height),factor=Math.min(.75,14400/max),w=(width*factor).toFixed(3),h=(height*factor).toFixed(3)
 add('%PDF-1.4\n%CLU\n')
 object(1,'<< /Type /Catalog /Pages 2 0 R >>')
 object(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
 object(3,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`)
 offsets[4]=cursor;add(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${filter} /Length ${data.length} >>\nstream\n`);add(data);add('\nendstream\nendobj\n')
 const paint=`q\n${w} 0 0 ${h} 0 0 cm\n/Im0 Do\nQ\n`
 object(5,`<< /Length ${encoder.encode(paint).length} >>\nstream\n${paint}endstream`)
 const xref=cursor;add('xref\n0 6\n0000000000 65535 f \n')
 for(let i=1;i<=5;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n')
 add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
 const out=new Uint8Array(cursor);let position=0;for(const chunk of chunks){out.set(chunk,position);position+=chunk.length}return out
}
