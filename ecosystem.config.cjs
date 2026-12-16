const path = require('node:path')
const fs = require('node:fs')
const logs = path.join(__dirname, 'data', 'logs')
fs.mkdirSync(logs, { recursive: true })
module.exports = {
  apps: [{
    name: 'protocol-studio',
    cwd: __dirname,
    script: 'pm2-entry.mjs',
    interpreter: process.execPath,
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    watch: false,
    wait_ready: true,
    listen_timeout: 10000,
    shutdown_with_message: true,
    kill_timeout: 8000,
    time: true,
    out_file: path.join(logs, 'studio-out.log'),
    error_file: path.join(logs, 'studio-error.log'),
    env: { NODE_ENV: 'production', HOST: process.env.HOST || '0.0.0.0', PORT: process.env.PORT || '4310', PROTOCOL_DATA: process.env.PROTOCOL_DATA || path.join(__dirname, 'data') }
  }]
}
