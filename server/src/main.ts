import { networkInterfaces } from 'node:os'
import { createApp } from './app.ts'
import { openDatabase } from './db.ts'

const port = Number(process.env.PORT ?? 8787)
const server = createApp(openDatabase()).listen(port, '0.0.0.0', error => {
  if (error) {
    console.error(error)
    process.exitCode = 1
    return
  }
  const address = server.address()
  if (!address || typeof address === 'string') return
  let printed = false
  for (const network of Object.values(networkInterfaces())) {
    for (const item of network ?? []) {
      if (item.family === 'IPv4' && !item.internal) {
        printed = true
        console.log(`http://${item.address}:${address.port}`)
      }
    }
  }
  if (!printed) console.log(`监听端口 ${address.port}`)
})
