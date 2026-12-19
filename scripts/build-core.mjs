import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url))
const build=spawnSync('cargo',['build','--manifest-path','core/engine/Cargo.toml','--release','--target','wasm32-unknown-unknown'],{cwd:root,stdio:'inherit'})
if(build.error||build.status!==0){console.error('Rust et la cible wasm32-unknown-unknown sont nécessaires pour cette commande.');process.exit(1)}
mkdirSync(root+'public/core',{recursive:true});copyFileSync(root+'core/engine/target/wasm32-unknown-unknown/release/clu_core.wasm',root+'public/core/clu_core.wasm')
