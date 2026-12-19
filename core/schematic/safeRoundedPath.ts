/** Layout measurements can temporarily coincide during a drag or resize. */
export function safeRoundedPath(path:string,roundCorners:(path:string,radius:number)=>{path:string},radius=200):string {
  const invalid=/\b(?:NaN|Infinity)\b/;
  if(invalid.test(path))return '';
  try {
    const rounded=roundCorners(path,radius).path;
    return rounded&&!invalid.test(rounded)?rounded:path;
  } catch { return path; }
}
