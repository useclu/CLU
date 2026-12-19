const fs = require('node:fs')
const path = require('node:path')
const dotenv = require('dotenv')
const root = path.resolve(__dirname, '..')
dotenv.config({ path: path.join(root, '.env') })
const version = process.env.VITE_APP_VERSION || '1.0.0'
fs.writeFileSync(path.join(root, 'public/version.txt'), `${version}\n`)
