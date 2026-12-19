// Install only when the local dependencies or manifest/lock fingerprint changed.
const fs = require('node:fs'); const crypto = require('node:crypto'); const cp = require('node:child_process');
const pkg = JSON.parse(fs.readFileSync('package.json','utf8'));
const [major,minor]=process.versions.node.split('.').map(Number);
if(major<22||(major===22&&minor<13)){console.error('CLU requiert Node.js 22.13 ou supérieur. Version actuelle : '+process.versions.node);process.exit(1)}
const lockFile = 'package-lock.json', stamp = 'node_modules/.clu-install-fingerprint';
function readLock() { try { return JSON.parse(fs.readFileSync(lockFile,'utf8')) } catch { return null } }
function stable(obj) { return JSON.stringify(Object.entries(obj || {}).sort(([a],[b])=>a.localeCompare(b))) }
function aligned(lock) { const root = lock?.packages?.['']; return !!root && ['dependencies','devDependencies','optionalDependencies'].every(k=>stable(root[k])===stable(pkg[k])) }
function fingerprint() { const hash=crypto.createHash('sha256'); for(const name of ['package.json',lockFile]) if(fs.existsSync(name)) hash.update(fs.readFileSync(name)); return hash.update(process.platform+process.arch+process.versions.node).digest('hex') }
const required = Object.keys({...pkg.dependencies,...pkg.devDependencies});
function installed() {
  const lock=readLock();
  return required.every(name=>{try{const actual=JSON.parse(fs.readFileSync(`node_modules/${name}/package.json`,'utf8'));return actual.version===lock?.packages?.[`node_modules/${name}`]?.version}catch{return false}})
}
let previous = ''; try { previous=fs.readFileSync(stamp,'utf8') } catch {}
if (previous === fingerprint() && aligned(readLock()) && installed()) process.exit(0);
const command = aligned(readLock()) ? 'ci' : 'install';
console.log(`CLU : préparation des dépendances (npm ${command})…`);
const result=cp.spawnSync('npm',[command],{stdio:'inherit'});
if (result.error || result.status!==0 || !installed() || !aligned(readLock())) { console.error('Installation incomplète. Vérifie le message npm ci-dessus.'); process.exit(1) }
fs.writeFileSync(stamp,fingerprint());
