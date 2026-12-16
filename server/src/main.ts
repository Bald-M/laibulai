import { networkInterfaces } from 'node:os'
import { createApp } from './app.ts'
import { openDatabase } from './db.ts'

const port = Number(process.env.PORT ?? 8787)
const server = createApp(openDatabase()).listen(port, '0.0.0.0', () => {
  const address = server.address()
  if (!address || typeof address === 'string') return
  for (const network of Object.values(networkInterfaces())) {
    for (const item of network ?? []) {
      if (item.family === 'IPv4' && !item.internal) {
        console.log(`http://${item.address}:${address.port}`)
      }
    }
  }
})
