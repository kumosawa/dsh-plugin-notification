/**
 * Host half of the notification center.
 *
 * It owns the three user-facing switches. The browser half (./client.js) renders
 * the reminder and reads these values through the settings form.
 *
 * Persistence notes:
 * - The only persisted state is these two booleans. The settings editor deletes
 *   the profile override row as soon as both values match the schema defaults,
 *   so "reset to defaults" leaves no configuration behind.
 * - `pruneStale` drops keys a previous version left in the override row, so a
 *   schema change cannot accumulate stale fields in the user's profile patch.
 */
import z from '@deepseek-ai/schemastery'

export const Config = z.object({
  popup: z.boolean().default(true).volatile().description('弹出顶层提醒卡片'),
  sound: z.boolean().default(true).volatile().description('提醒时播放提示音'),
  system: z.boolean().default(true).volatile().description('窗口不在前台时发送系统通知'),
})

const FIELDS = new Set(['popup', 'sound', 'system'])

/** Defer hygiene work so it never delays plugin activation. */
export function apply(ctx) {
  ctx.effect(() => {
    const timer = setTimeout(() => { void pruneStale(ctx) }, 0)
    return () => { clearTimeout(timer) }
  }, 'notification-center: stale preference cleanup')
}

async function pruneStale(ctx) {
  try {
    const entry = ctx.fiber?.entry
    const editor = ctx.get('configEditor')
    if (entry === undefined || editor === undefined) return
    const raw = entry.options?.config
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return
    const stale = Object.keys(raw).filter(key => !FIELDS.has(key))
    if (stale.length === 0) return
    ctx.logger?.info?.('notification-center: dropping stale preference keys %s', stale.join(', '))
    await editor.edit(entry, current => {
      const next = {}
      for (const [key, value] of Object.entries(current)) {
        if (FIELDS.has(key)) next[key] = value
      }
      return next
    })
  } catch (error) {
    ctx.logger?.warn?.(error)
  }
}
