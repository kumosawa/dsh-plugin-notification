/**
 * Host half of the notification center.
 *
 * It owns the nine user-facing switches: three global channel switches, then one
 * switch per channel for each notification family (interruptions and finished
 * responses). The browser half (./client.js) renders the reminders and reads
 * these values through the settings form.
 *
 * Persistence notes:
 * - The legacy `popup` / `sound` / `system` keys keep their meaning and now
 *   describe the interruption family, so an existing profile override keeps its
 *   values without a migration. The global and completion keys are new and
 *   default to on, which leaves every channel enabled out of the box.
 * - The only persisted state is these nine booleans. The settings editor deletes
 *   the profile override row as soon as every value matches the schema defaults,
 *   so "reset to defaults" leaves no configuration behind.
 * - `pruneStale` drops keys a previous version left in the override row, so a
 *   schema change cannot accumulate stale fields in the user's profile patch.
 */
import z from '@deepseek-ai/schemastery'

export const Config = z.object({
  globalPopup: z.boolean().default(true).volatile().description('总开关：所有类别共用的顶层提醒卡片'),
  globalSound: z.boolean().default(true).volatile().description('总开关：所有类别共用的提示音'),
  globalSystem: z.boolean().default(true).volatile().description('总开关：所有类别共用的系统通知'),
  popup: z.boolean().default(true).volatile().description('对话中断：弹出顶层提醒卡片'),
  sound: z.boolean().default(true).volatile().description('对话中断：提醒时播放提示音'),
  system: z.boolean().default(true).volatile().description('对话中断：窗口不在前台时发送系统通知'),
  completionPopup: z.boolean().default(true).volatile().description('对话结束：弹出顶层提醒卡片'),
  completionSound: z.boolean().default(true).volatile().description('对话结束：回答结束时播放提示音'),
  completionSystem: z.boolean().default(true).volatile().description('对话结束：窗口不在前台时发送系统通知'),
})

const FIELDS = new Set([
  'globalPopup', 'globalSound', 'globalSystem',
  'popup', 'sound', 'system',
  'completionPopup', 'completionSound', 'completionSystem',
])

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
