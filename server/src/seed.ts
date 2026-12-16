import { openDatabase, transaction } from './db.ts'
import { hash, newId, newToken } from './tokens.ts'

const examples = [
  { slug: 'demo-open', title: '月球茶会', capacity: 4, count: 2 },
  { slug: 'demo-full', title: '星际双人赛', capacity: 2, count: 2 },
  { slug: 'demo-empty', title: '云朵观测团', capacity: 6, count: 0 },
  { slug: 'demo-started', title: '行星读书会', capacity: 5, count: 1 },
]
const db = openDatabase()
try {
  const snippets = transaction(db, () => {
    // 事务内按删掉的活动编号清理报名，避免重建时复用编号带入旧名单。
    const removeEvent = db.prepare('DELETE FROM events WHERE slug = ? RETURNING id')
    const removeRegistrations = db.prepare('DELETE FROM registrations WHERE event_id = ?')
    for (const { slug } of examples) {
      const removed = removeEvent.get(slug)
      if (removed) removeRegistrations.run(removed.id)
    }

    const now = Date.now()
    const hour = 3600000
    return examples.map(({ slug, title, capacity, count }) => {
      const organizerToken = newToken()
      const start = slug === 'demo-started' ? now - hour : now + 72 * hour
      const { lastInsertRowid } = db.prepare(`
        INSERT INTO events (slug, title, start_at, location, capacity, organizer_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(slug, title, start, '星云广场', capacity, hash(organizerToken), now - 3 * hour)
      for (let i = 0; i < count; i++) {
        db.prepare(`INSERT INTO registrations (id, event_id, nickname, phone, token_hash, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`).run(newId(), lastInsertRowid, ['土豆', '蘑菇'][i],
          '1380000000' + (i + 1), hash(newToken()), now - 2 * hour + i)
      }
      return `localStorage.setItem('laibulai:event:${slug}', '${JSON.stringify({ organizerToken })}')`
    })
  })
  console.log(snippets.join('\n'))
} finally {
  db.close()
}
