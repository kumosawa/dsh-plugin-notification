/**
 * Browser half of the notification center.
 *
 * Two families share the three channels:
 * - an interruption: a Session gains a pending interaction that waits for the
 *   user — an approval request, a structured question, or a plan review;
 * - a completion: an Agent stops running, so one answer round has ended.
 *
 * The signal is the public `uiSession.sessionStatus` snapshot, so the plugin
 * needs no waterfall seat and keeps working for Sessions the user is not
 * looking at. Running transitions are compared with the previous snapshot, and
 * a completion is skipped when the same snapshot carries a pending interaction
 * — that turn end is already announced by the interruption family.
 *
 * Channels:
 * - a frame-wide stack of cards at the top of the window; the Session already on
 *   screen never gets a card, entering a Session clears its cards, and a newer
 *   event stacks on top of the older ones;
 * - one chime per event family in a snapshot (several events arriving together
 *   share one chime); interruptions keep the original rising notes, while a
 *   finished answer plays the same three notes falling;
 * - one operating-system notification per event, only while the window does not
 *   have focus, so a user who walked away still notices. A completion that
 *   happened in the foreground is not announced later when the user leaves:
 *   the answer was already on screen.
 *
 * Switches:
 * - three global channel switches (top-layer card, chime, system notification)
 *   gate every family;
 * - each family has its own three switches; a family switch is disabled while
 *   its global switch is off, but its stored value is never rewritten;
 * - the legacy `popup` / `sound` / `system` keys keep their old meaning and now
 *   describe the interruption family, so existing profiles need no migration.
 *   The global and completion keys are new and default to on, so a fresh
 *   profile starts with every channel enabled for every family.
 */
window.__ModuleLoader__.load({
  id: '@local/notification-center',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'notification-center'
    const SLOT = 'shell.overlay'
    const MAX_CARDS = 5
    const STACK_OFFSET = 14

    const zh = {
      'kind.approval': '需要你的授权',
      'kind.question': '等待你的回答',
      'kind.plan-review': '计划等待审阅',
      'kind.completion': '对话结束',
      'kind.generic': '有新的待处理请求',
      'sessionFallback': '未命名会话',
      'open': '打开会话',
      'dismiss': '忽略',
      'overflow': '还有 {count} 条提醒',
      'completion.detail': '本轮回答已结束',
      'config.summary': '全局与分类提醒开关',
      'config.loading': '正在读取配置…',
      'config.unavailable': '该条目没有可编辑的配置',
      'config.failed': '保存失败，请重试',
      'config.listSeparator': '、',
      'config.global.title': '总开关',
      'config.global.description': '关闭某一通道后，所有类别都不再通过该通道提醒；下面各类别开关的值会保留。',
      'config.global.popup.description': '所有类别共用的顶层卡片总开关',
      'config.global.sound.description': '所有类别共用的提示音总开关',
      'config.global.system.description': '所有类别共用的系统通知总开关',
      'config.channel.popup.label': '顶层卡片',
      'config.channel.sound.label': '提示音',
      'config.channel.system.label': '系统通知',
      'config.category.completion.title': '对话结束',
      'config.category.completion.description': 'Agent 完成一轮回答后提醒。',
      'config.category.completion.popup.description': '回答结束后显示顶层卡片（当前会话不弹卡片）',
      'config.category.completion.sound.description': '每轮回答结束时播放一次提示音',
      'config.category.completion.system.description': '窗口不在前台时，回答结束后发送系统通知',
      'config.category.interrupt.title': '对话中断',
      'config.category.interrupt.description': '工具授权、提问或计划审阅等待你处理时提醒。',
      'config.category.interrupt.popup.description': '等待你处理时显示顶层卡片（当前会话不弹卡片）',
      'config.category.interrupt.sound.description': '每个新的等待请求播放一次提示音',
      'config.category.interrupt.system.description': '窗口不在前台时，为每个等待请求发送系统通知',
      'config.category.suspended': '总开关已关闭：{channels}。这些开关暂时不可用，但保存的值不会被修改。',
    }

    const en = {
      'kind.approval': 'Approval needed',
      'kind.question': 'Your answer is needed',
      'kind.plan-review': 'Plan awaiting review',
      'kind.completion': 'Response finished',
      'kind.generic': 'Action needed',
      'sessionFallback': 'Untitled session',
      'open': 'Open session',
      'dismiss': 'Dismiss',
      'overflow': '{count} more reminders',
      'completion.detail': 'The response has finished',
      'config.summary': 'Global and per-category reminder switches',
      'config.loading': 'Reading configuration…',
      'config.unavailable': 'This entry has no editable configuration',
      'config.failed': 'Could not save; try again',
      'config.listSeparator': ', ',
      'config.global.title': 'Global switches',
      'config.global.description': 'Turning a channel off stops every category from using it. The category switches below keep their saved values.',
      'config.global.popup.description': 'Global top-layer card switch shared by every category',
      'config.global.sound.description': 'Global chime switch shared by every category',
      'config.global.system.description': 'Global system-notification switch shared by every category',
      'config.channel.popup.label': 'Top-layer card',
      'config.channel.sound.label': 'Chime',
      'config.channel.system.label': 'System notification',
      'config.category.completion.title': 'Response finished',
      'config.category.completion.description': 'Remind me when the Agent finishes an answer round.',
      'config.category.completion.popup.description': 'Show a card when an answer round ends (never for the session on screen)',
      'config.category.completion.sound.description': 'Play one chime at the end of each answer round',
      'config.category.completion.system.description': 'Send a system notification when an answer round ends while the window is in the background',
      'config.category.interrupt.title': 'Interruptions',
      'config.category.interrupt.description': 'Remind me when an approval, question, or plan review waits for me.',
      'config.category.interrupt.popup.description': 'Show a card while a request waits for you (never for the session on screen)',
      'config.category.interrupt.sound.description': 'Play one chime for each new waiting request',
      'config.category.interrupt.system.description': 'Send a system notification for each waiting request while the window is in the background',
      'config.category.suspended': 'Global switches are off: {channels}. These switches are unavailable, but their saved values are left unchanged.',
    }

    const KIND_KEYS = new Set(['approval', 'question', 'plan-review', 'completion'])
    const CATEGORIES = ['global', 'interrupt', 'completion']
    const CHANNELS = ['popup', 'sound', 'system']

    /* ------------------------------------------------------------------ prefs */

    /**
     * Normalize the flat settings row into global / interruption / completion
     * switches. A missing value means the schema default, which is on.
     * @param {object | undefined} value raw form value, possibly incomplete.
     */
    function makePrefs(value) {
      const source = value !== null && typeof value === 'object' ? value : undefined
      const on = (key) => source === undefined || source[key] !== false
      return Object.freeze({
        global: Object.freeze({
          popup: on('globalPopup'),
          sound: on('globalSound'),
          system: on('globalSystem'),
        }),
        interrupt: Object.freeze({
          popup: on('popup'),
          sound: on('sound'),
          system: on('system'),
        }),
        completion: Object.freeze({
          popup: on('completionPopup'),
          sound: on('completionSound'),
          system: on('completionSystem'),
        }),
      })
    }

    function samePrefs(left, right) {
      return CATEGORIES.every(category => CHANNELS.every(channel => left[category][channel] === right[category][channel]))
    }

    /** One channel fires only when both its global switch and its family switch are on. */
    function enabledFor(prefs, category, channel) {
      return prefs.global[channel] === true && prefs[category][channel] === true
    }

    const DEFAULT_PREFS = makePrefs(undefined)

    /* ------------------------------------------------------------------ store */

    const listeners = new Set()

    /**
     * `entries` holds one record per event, newest first, whether or not it
     * currently renders a card. `mainId` is the Session on screen.
     * @type {{ entries: readonly object[], mainId: string | undefined, pending: number, prefs: ReturnType<typeof makePrefs> }}
     */
    let state = Object.freeze({
      entries: Object.freeze([]),
      mainId: undefined,
      pending: 0,
      prefs: DEFAULT_PREFS,
    })

    function emit() {
      for (const listener of [...listeners]) {
        try {
          listener()
        } catch {
          // One broken subscriber must not strand the others.
        }
      }
    }

    function setState(patch) {
      const next = { ...state, ...patch }
      if (next.entries === state.entries
        && next.mainId === state.mainId
        && next.pending === state.pending
        && next.prefs === state.prefs) return
      state = Object.freeze(next)
      emit()
    }

    function getState() {
      return state
    }

    function subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    }

    /* ------------------------------------------------------------------ sound */

    let audioContext

    // The original three-note rising chime used for interruptions.
    const RISING_NOTES = [[784, 0, 0.18], [1046.5, 0.16, 0.22], [1318.5, 0.32, 0.34]]
    // The same notes in reverse for a finished answer, so the two families can be
    // told apart by ear without changing the timbre.
    const FALLING_NOTES = [[1318.5, 0, 0.18], [1046.5, 0.16, 0.22], [784, 0.32, 0.34]]

    /**
     * Play one short three-note chime; best effort when the browser refuses audio.
     * @param {boolean} [falling] play the high-to-low answer-finished variant.
     */
    function chime(falling = false) {
      try {
        const Ctor = window.AudioContext || window.webkitAudioContext
        if (Ctor === undefined) return
        if (audioContext === undefined) audioContext = new Ctor()
        if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {})
        const start = audioContext.currentTime + 0.02
        const notes = falling ? FALLING_NOTES : RISING_NOTES
        for (const [frequency, offset, duration] of notes) {
          const oscillator = audioContext.createOscillator()
          const gain = audioContext.createGain()
          oscillator.type = 'sine'
          oscillator.frequency.setValueAtTime(frequency, start + offset)
          gain.gain.setValueAtTime(0.0001, start + offset)
          gain.gain.exponentialRampToValueAtTime(0.16, start + offset + 0.02)
          gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + duration)
          oscillator.connect(gain)
          gain.connect(audioContext.destination)
          oscillator.start(start + offset)
          oscillator.stop(start + offset + duration + 0.02)
        }
      } catch {
        // Sound is best effort: a blocked AudioContext must not break the card.
      }
    }

    /* ----------------------------------------------------------------- styles */

    const STYLES = `
div.nc-seat {
  position: absolute;
  top: calc(var(--dsh-frame-chrome-top, 0px) + 12px);
  left: 50%;
  transform: translateX(-50%);
  width: min(560px, calc(100% - 32px));
  z-index: 30;
  pointer-events: none;
}
div.nc-stack { position: relative; }
div.nc-card {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay);
  border: 1px solid var(--dsw-alias-border-l1);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.45;
  transition: transform 160ms ease, opacity 160ms ease;
}
.nc-icon { flex: none; margin-top: 1px; display: flex; color: var(--dsw-alias-state-warn-primary); }
.nc-icon-success { color: var(--dsw-alias-state-success-primary); }
.nc-main { flex: 1; min-width: 0; }
.nc-title { font-weight: 600; }
.nc-meta {
  margin-top: 2px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.nc-tool {
  padding: 0 5px;
  border-radius: 4px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  font-family: var(--dsh-code-font-family, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 11px;
}
.nc-detail {
  margin-top: 6px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.nc-actions { flex: none; display: flex; align-items: center; gap: 4px; }
.nc-open {
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-brand-primary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.nc-open:hover { border-color: var(--dsw-alias-brand-primary); }
.nc-open:focus-visible, .nc-dismiss:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.nc-dismiss {
  padding: 2px 6px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}
.nc-dismiss:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.nc-live {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
.nc-overflow {
  margin-top: 8px;
  text-align: center;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  pointer-events: none;
}
.nc-cfg { display: flex; flex-direction: column; }
.nc-cfg-group { margin-top: 20px; }
.nc-cfg-group:first-child { margin-top: 0; }
.nc-cfg-group-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.nc-cfg-group-desc { margin-top: 3px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.nc-cfg-hint { margin-top: 6px; padding: 0 2px; font-size: 12px; color: var(--dsw-alias-state-warn-primary); }
.nc-cfg-row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 2px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.nc-cfg-text { flex: 1; min-width: 0; }
.nc-cfg-label { font-size: 13px; color: var(--dsw-alias-label-primary); }
.nc-cfg-desc { margin-top: 2px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.nc-cfg-note { padding: 12px 2px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.nc-switch {
  position: relative;
  flex: none;
  width: 36px;
  height: 20px;
  padding: 0;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;
}
.nc-switch-on {
  background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary);
}
.nc-switch-knob {
  position: absolute;
  top: 1px;
  left: 1px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--dsw-alias-bg-base);
  transition: transform 120ms ease;
}
.nc-switch-on .nc-switch-knob { transform: translateX(16px); }
.nc-switch:disabled { opacity: 0.5; cursor: default; }
.nc-switch:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  div.nc-card, .nc-switch, .nc-switch-knob { transition: none; }
}
`

    /* ------------------------------------------------------------------- apply */

    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      const uiSession = ctx.uiSession
      const sessions = ctx.sessions

      ctx.effect(() => ctx.locale.register(NS, 'zh', zh), 'notification-center: zh dictionary')
      ctx.effect(() => ctx.locale.register(NS, 'en', en), 'notification-center: en dictionary')
      ctx.effect(() => ctx.on('locale/change', () => { emit() }), 'notification-center: locale refresh')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.notificationCenter = ''
        style.textContent = STYLES
        document.head.appendChild(style)
        return () => { style.remove() }
      }, 'notification-center: styles')

      /** Localized presentation copy wins over the raw reason when the asker supplies it. */
      function detailOf(interaction) {
        const display = interaction.displayReason
        if (display !== null && typeof display === 'object') {
          try {
            const text = ctx.locale.resolveText(display)
            if (typeof text === 'string' && text.length > 0) return text
          } catch {
            // Fall through to the raw reason.
          }
          if (typeof display.en === 'string' && display.en.length > 0) return display.en
        }
        // A structured question carries its own copy rather than an approval reason.
        const question = Array.isArray(interaction.questions) ? interaction.questions[0] : undefined
        if (question !== undefined && question !== null && typeof question.question === 'string' && question.question.length > 0) {
          return question.question
        }
        return typeof interaction.reason === 'string' ? interaction.reason : ''
      }

      function titleOf(sessionId) {
        const row = sessions.list.getSnapshot().byId[sessionId]
        const title = row?.displayTitle
        return typeof title === 'string' && title.length > 0 ? title : t('sessionFallback')
      }

      function mainSessionId() {
        const list = sessions.list.getSnapshot()
        for (const id of list.ids) {
          if ((list.byId[id]?.retainedBy?.mainView ?? 0) > 0) return id
        }
        return undefined
      }

      function kindKeyOf(kind) {
        return KIND_KEYS.has(kind) ? `kind.${kind}` : 'kind.generic'
      }

      let eventSeq = 0

      function makeEntry(sessionId, interaction) {
        const order = ++eventSeq
        return Object.freeze({
          id: `${sessionId}::${interaction.key}`,
          order,
          category: 'interrupt',
          sessionId,
          key: interaction.key,
          kind: typeof interaction.kind === 'string' ? interaction.kind : 'generic',
          toolName: typeof interaction.toolName === 'string' ? interaction.toolName : undefined,
          title: titleOf(sessionId),
          detail: detailOf(interaction),
          dismissed: false,
        })
      }

      function makeCompletionEntry(sessionId, hideCard) {
        const order = ++eventSeq
        return Object.freeze({
          id: `${sessionId}::completion::${order}`,
          order,
          category: 'completion',
          sessionId,
          kind: 'completion',
          toolName: undefined,
          title: titleOf(sessionId),
          detail: t('completion.detail'),
          // The Session on screen already shows the answer; a card must not
          // surface later just because the user switched to another Session.
          card: !hideCard,
          // A completion that happened in the foreground is not announced again
          // when the user later leaves the window; the card was already visible.
          background: !pageFocused(),
          dismissed: false,
        })
      }

      /** Whether the page currently has the user's attention; a background window does not. */
      function pageFocused() {
        try {
          if (document.hidden === true || document.visibilityState !== 'visible') return false
          return typeof document.hasFocus === 'function' ? document.hasFocus() : true
        } catch {
          return true
        }
      }

      const systemNotes = new Map()
      const systemNotified = new Set()

      function closeSystemNote(id) {
        const note = systemNotes.get(id)
        if (note === undefined) return
        systemNotes.delete(id)
        try {
          note.close()
        } catch {
          // A closed or already-gone OS notification is not an error.
        }
      }

      function closeAllSystemNotes() {
        for (const id of [...systemNotes.keys()]) closeSystemNote(id)
      }

      function closeSystemNotesWhere(predicate) {
        for (const entry of [...state.entries]) {
          if (predicate(entry)) closeSystemNote(entry.id)
        }
      }

      /**
       * Raise the operating system's own notification, which stays visible while the
       * window is behind another application. Best effort: a denied permission or an
       * unsupported platform leaves the in-app card as the only channel.
       * @returns whether the OS accepted the notification, so a caller may retry later.
       */
      function showSystemNote(entry) {
        try {
          if (typeof window.Notification !== 'function') return false
          if (window.Notification.permission === 'denied') return false
          if (window.Notification.permission === 'default') {
            void window.Notification.requestPermission().catch(() => {})
          }
          const body = [
            entry.title,
            entry.toolName === undefined ? '' : `[${entry.toolName}]`,
            entry.detail,
          ].filter(part => typeof part === 'string' && part.length > 0).join(' \u00b7 ')
          const note = new window.Notification(t(kindKeyOf(entry.kind)), {
            body: body.slice(0, 220),
            silent: true,
          })
          note.onclick = () => {
            try {
              window.focus()
            } catch {
              // Focus is the OS's call; opening the Session still lands the user there.
            }
            openSession(entry.sessionId)
          }
          note.onclose = () => {
            if (systemNotes.get(entry.id) === note) systemNotes.delete(entry.id)
          }
          systemNotes.set(entry.id, note)
          return true
        } catch {
          // OS notifications are best effort only.
          return false
        }
      }

      /** One OS notification per event, and only while the window is in the background. */
      function maybeSystemNote() {
        if (pageFocused()) return
        let shown = 0
        for (const entry of state.entries) {
          if (shown >= 3) break
          if (entry.dismissed || systemNotified.has(entry.id)) continue
          // A completion seen in the foreground is not worth announcing when the
          // user later looks away.
          if (entry.category === 'completion' && entry.background !== true) continue
          if (!enabledFor(state.prefs, entry.category, 'system')) continue
          if (showSystemNote(entry)) {
            systemNotified.add(entry.id)
            shown += 1
          }
        }
      }

      function openSession(sessionId) {
        try {
          ctx.uiWorkspace.openSession(sessionId)
        } catch {
          // Keep the card so the user can retry from the sidebar.
          return
        }
        removeSessionCards(sessionId)
      }

      function removeSessionCards(sessionId) {
        if (!state.entries.some(entry => entry.sessionId === sessionId)) return
        setState({ entries: state.entries.filter(entry => entry.sessionId !== sessionId) })
      }

      function dismissCard(id) {
        const entry = state.entries.find(item => item.id === id)
        if (entry === undefined || entry.dismissed) return
        closeSystemNote(id)
        setState({
          entries: state.entries.map(item => item === entry ? { ...item, dismissed: true } : item),
        })
      }

      let known = new Map()
      let knownRunning = new Map()

      function syncStatus() {
        const snapshot = uiSession.sessionStatus.getSnapshot()
        const list = sessions.list.getSnapshot()
        const pending = new Map()
        const runningNow = new Map()
        const completed = []
        for (const [sessionId, status] of snapshot) {
          const interaction = status.pendingInteraction
          if (interaction !== undefined && interaction !== null) pending.set(sessionId, interaction)
          if (status.running === true || status.running === false) {
            runningNow.set(sessionId, status.running)
            if (status.running === false && knownRunning.get(sessionId) === true) completed.push(sessionId)
          }
        }
        knownRunning = runningNow

        const mainId = mainSessionId()
        // Entering a Session from elsewhere drops its cards for good; a request
        // that merely arrived while that Session was already open keeps only its
        // OS-notification safety net.
        const entered = mainId !== undefined && state.mainId !== undefined && mainId !== state.mainId

        const kept = state.entries.filter((entry) => {
          if (entry.category === 'completion') {
            const status = snapshot.get(entry.sessionId)
            if (status === undefined) return false
            // A new turn or a pending interaction supersedes the finished one.
            if (status.running === true) return false
            if (status.pendingInteraction !== undefined && status.pendingInteraction !== null) return false
            return !(entered && entry.sessionId === mainId)
          }
          const interaction = pending.get(entry.sessionId)
          if (interaction === undefined || interaction.key !== entry.key) return false
          if (entered && entry.sessionId === mainId) return false
          return true
        })

        // Every interaction this snapshot introduces.
        const additions = []
        for (const [sessionId, interaction] of pending) {
          if (known.get(sessionId) === interaction.key) continue
          if (kept.some(entry => entry.category === 'interrupt' && entry.sessionId === sessionId && entry.key === interaction.key)) continue
          additions.push(makeEntry(sessionId, interaction))
        }
        known = new Map([...pending].map(([sessionId, interaction]) => [sessionId, interaction.key]))

        // A turn that ended while the same snapshot still waits for the user is an
        // interruption, not a completion; the interruption family announces it.
        const completions = []
        for (const sessionId of completed) {
          if (pending.has(sessionId)) continue
          const row = list.byId[sessionId]
          // Subagent Sessions are not user-facing list rows of their own.
          if (row === undefined || row.origin === 'subagent') continue
          completions.push(makeCompletionEntry(sessionId, sessionId === mainId))
        }

        const fresh = [...additions, ...completions]
        const entries = fresh.length === 0
          ? kept
          : [...fresh, ...kept].sort((left, right) => right.order - left.order)

        const live = new Set(entries.map(entry => entry.id))
        for (const id of [...systemNotified]) {
          if (live.has(id)) continue
          systemNotified.delete(id)
          closeSystemNote(id)
        }
        for (const id of [...systemNotes.keys()]) if (!live.has(id)) closeSystemNote(id)

        const changed = entries.length !== state.entries.length
          || entries.some((entry, index) => entry !== state.entries[index])
        setState({
          entries: changed ? Object.freeze(entries) : state.entries,
          mainId,
          pending: pending.size,
        })

        if (additions.length > 0 && enabledFor(state.prefs, 'interrupt', 'sound')) chime()
        if (completions.length > 0 && enabledFor(state.prefs, 'completion', 'sound')) chime(true)
        if (additions.length > 0 || completions.length > 0) maybeSystemNote()
      }

      ctx.effect(() => uiSession.sessionStatus.subscribe(syncStatus), 'notification-center: session status')
      ctx.effect(() => sessions.list.subscribe(syncStatus), 'notification-center: session list')
      syncStatus()

      // A request that arrived while the user was present still deserves a system
      // notification once they leave the window with it unanswered.
      ctx.effect(() => {
        const onAttentionLost = () => { maybeSystemNote() }
        window.addEventListener('blur', onAttentionLost)
        document.addEventListener('visibilitychange', onAttentionLost)
        return () => {
          window.removeEventListener('blur', onAttentionLost)
          document.removeEventListener('visibilitychange', onAttentionLost)
        }
      }, 'notification-center: background reminder')

      ctx.inject(['configForms'], (scope) => {
        const form = scope.configForms.get(NS)
        const read = () => {
          const snapshot = form.getSnapshot()
          const value = snapshot.status === 'ready' && snapshot.value !== undefined ? snapshot.value : undefined
          const prefs = makePrefs(value)
          if (samePrefs(prefs, state.prefs)) return
          if (!prefs.global.system) {
            closeAllSystemNotes()
          } else {
            if (!prefs.interrupt.system) closeSystemNotesWhere(entry => entry.category === 'interrupt')
            if (!prefs.completion.system) closeSystemNotesWhere(entry => entry.category === 'completion')
          }
          setState({ prefs })
        }
        scope.effect(() => form.subscribe(read), 'notification-center: preference subscription')
        read()
      })

      function icon() {
        return h('svg', {
          viewBox: '0 0 24 24',
          width: 18,
          height: 18,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        }, [
          h('path', { key: 'body', d: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9' }),
          h('path', { key: 'clapper', d: 'M13.7 21a2 2 0 0 1-3.4 0' }),
        ])
      }

      function checkIcon() {
        return h('svg', {
          viewBox: '0 0 24 24',
          width: 18,
          height: 18,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        }, [
          h('circle', { key: 'ring', cx: 12, cy: 12, r: 9 }),
          h('path', { key: 'check', d: 'm8.5 12 2.4 2.4 4.6-4.8' }),
        ])
      }

      function Card({ entry, index, stacked }) {
        const scrim = stacked && index > 0
        const style = scrim
          ? {
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              transform: `translateY(${index * STACK_OFFSET}px) scale(${1 - index * 0.02})`,
              transformOrigin: 'top center',
              zIndex: 20 - index,
              opacity: 0.94,
            }
          : { marginTop: index === 0 ? 0 : 8, position: 'relative', zIndex: 20 - index }
        const completion = entry.category === 'completion'
        return h('div', {
          className: 'nc-card',
          style,
          'data-stacked': scrim ? '' : undefined,
          'aria-hidden': scrim ? true : undefined,
        }, [
          h('div', {
            key: 'icon',
            className: completion ? 'nc-icon nc-icon-success' : 'nc-icon',
          }, completion ? checkIcon() : icon()),
          h('div', { key: 'main', className: 'nc-main' }, [
            h('div', { key: 'title', className: 'nc-title' }, t(kindKeyOf(entry.kind))),
            h('div', { key: 'meta', className: 'nc-meta' }, [
              h('span', { key: 'session' }, entry.title),
              entry.toolName === undefined
                ? null
                : h('span', { key: 'tool', className: 'nc-tool' }, entry.toolName),
            ]),
            entry.detail.length > 0
              ? h('div', { key: 'detail', className: 'nc-detail' }, entry.detail)
              : null,
          ]),
          h('div', { key: 'actions', className: 'nc-actions' }, [
            h('button', {
              key: 'open',
              type: 'button',
              className: 'nc-open',
              tabIndex: scrim ? -1 : undefined,
              onClick: () => { openSession(entry.sessionId) },
            }, t('open')),
            h('button', {
              key: 'dismiss',
              type: 'button',
              className: 'nc-dismiss',
              title: t('dismiss'),
              'aria-label': t('dismiss'),
              tabIndex: scrim ? -1 : undefined,
              onClick: () => { dismissCard(entry.id) },
            }, '\u00d7'),
          ]),
        ])
      }

      function CardStack() {
        const current = React.useSyncExternalStore(subscribe, getState, getState)
        const [expanded, setExpanded] = React.useState(false)
        // The Session already on screen owns its own prompt; it never gets a card,
        // and its OS notification remains the only background reminder.
        const visible = current.entries.filter(entry =>
          !entry.dismissed
          && entry.card !== false
          && entry.sessionId !== current.mainId
          && enabledFor(current.prefs, entry.category, 'popup'))
        const cards = visible.slice(0, MAX_CARDS)
        const overflow = visible.length - cards.length
        React.useEffect(() => {
          if (expanded && cards.length <= 1) setExpanded(false)
        }, [expanded, cards.length])
        const newest = cards[0]
        const live = newest === undefined ? '' : `${t(kindKeyOf(newest.kind))} \u00b7 ${newest.title}`
        const stacked = !expanded && cards.length > 1
        return h('div', { className: 'nc-seat' }, [
          h('div', {
            key: 'live',
            className: 'nc-live',
            role: 'status',
            'aria-live': 'polite',
            'aria-atomic': 'true',
          }, live),
          cards.length === 0 ? null : h('div', {
            key: 'stack',
            className: 'nc-stack',
            style: stacked ? { paddingBottom: `${(cards.length - 1) * STACK_OFFSET}px` } : undefined,
            onMouseEnter: () => { setExpanded(true) },
            onMouseLeave: () => { setExpanded(false) },
            onFocus: () => { setExpanded(true) },
            onBlur: (event) => {
              if (event.relatedTarget === null || !event.currentTarget.contains(event.relatedTarget)) setExpanded(false)
            },
          }, cards.map((entry, index) => h(Card, {
            key: entry.id,
            entry,
            index,
            stacked,
          }))),
          overflow > 0
            ? h('div', { key: 'overflow', className: 'nc-overflow' }, t('overflow', { count: overflow }))
            : null,
        ])
      }

      ctx.slots.inject(SLOT, () => ctx.slots.register({
        name: SLOT,
        id: NS,
        order: 40,
      }, CardStack))

      function ConfigRow({ label, description, checked, disabled, onChange }) {
        return h('div', { className: 'nc-cfg-row' }, [
          h('div', { key: 'text', className: 'nc-cfg-text' }, [
            h('div', { key: 'label', className: 'nc-cfg-label' }, label),
            h('div', { key: 'description', className: 'nc-cfg-desc' }, description),
          ]),
          h('button', {
            key: 'switch',
            type: 'button',
            role: 'switch',
            'aria-checked': checked,
            'aria-label': label,
            className: `nc-switch${checked ? ' nc-switch-on' : ''}`,
            disabled,
            onClick: onChange,
          }, h('span', { className: 'nc-switch-knob' })),
        ])
      }

      function ConfigGroup({ title, description, hint, rows }) {
        return h('section', { className: 'nc-cfg-group' }, [
          h('div', { key: 'header' }, [
            h('div', { key: 'title', className: 'nc-cfg-group-title' }, title),
            description === undefined
              ? null
              : h('div', { key: 'description', className: 'nc-cfg-group-desc' }, description),
          ]),
          ...rows,
          hint === undefined ? null : h('div', { key: 'hint', className: 'nc-cfg-hint' }, hint),
        ])
      }

      /**
       * The row page's form body. The Plugins page draws the title, icon, and
       * breadcrumb itself, so this renders the global switches and then one
       * switch per channel for each notification family.
       */
      function RowConfig({ form, t: translate }) {
        const [failed, setFailed] = React.useState(false)
        const tr = translate
        if (form === undefined) return h('div', { className: 'nc-cfg-note' }, tr('config.unavailable'))
        const formState = form.state
        if (formState.status === 'loading') return h('div', { className: 'nc-cfg-note' }, tr('config.loading'))
        if (formState.status === 'unavailable') return h('div', { className: 'nc-cfg-note' }, tr('config.unavailable'))
        const value = formState.value ?? {}
        const locked = formState.writable !== true
        const global = {
          popup: value.globalPopup !== false,
          sound: value.globalSound !== false,
          system: value.globalSystem !== false,
        }
        const submit = (field, next) => {
          setFailed(false)
          form.mutate([{ op: 'set', path: [field], value: next }], formState.revision).then(
            (accepted) => { if (!accepted) setFailed(true) },
            () => { setFailed(true) },
          )
        }
        const channelRow = (field, category, channel) => {
          const checked = value[field] !== false
          const disabled = locked || (category !== 'global' && !global[channel])
          return h(ConfigRow, {
            key: field,
            label: tr(`config.channel.${channel}.label`),
            description: tr(`config.${category}.${channel}.description`),
            checked,
            disabled,
            onChange: () => { submit(field, !checked) },
          })
        }
        const suspended = () => {
          if (locked) return undefined
          const off = CHANNELS.filter(channel => !global[channel])
          if (off.length === 0) return undefined
          return tr('config.category.suspended', {
            channels: off.map(channel => tr(`config.channel.${channel}.label`)).join(tr('config.listSeparator')),
          })
        }
        return h('div', { className: 'nc-cfg' }, [
          h(ConfigGroup, {
            key: 'global',
            title: tr('config.global.title'),
            description: tr('config.global.description'),
            rows: [
              channelRow('globalPopup', 'global', 'popup'),
              channelRow('globalSound', 'global', 'sound'),
              channelRow('globalSystem', 'global', 'system'),
            ],
          }),
          h(ConfigGroup, {
            key: 'completion',
            title: tr('config.category.completion.title'),
            description: tr('config.category.completion.description'),
            hint: suspended(),
            rows: [
              channelRow('completionPopup', 'completion', 'popup'),
              channelRow('completionSound', 'completion', 'sound'),
              channelRow('completionSystem', 'completion', 'system'),
            ],
          }),
          h(ConfigGroup, {
            key: 'interrupt',
            title: tr('config.category.interrupt.title'),
            description: tr('config.category.interrupt.description'),
            hint: suspended(),
            rows: [
              channelRow('popup', 'interrupt', 'popup'),
              channelRow('sound', 'interrupt', 'sound'),
              channelRow('system', 'interrupt', 'system'),
            ],
          }),
          failed ? h('div', { key: 'failed', className: 'nc-cfg-note' }, tr('config.failed')) : null,
        ])
      }

      // The Plugins page draws configuration only for a plugin that registers its
      // own row page; a Config schema alone has no UI there.
      ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
        name: 'plugins.row.config',
        key: '@local/notification-center#notification-center',
        locale: NS,
      }, ({ view, form, t: translate }) => (view === 'summary'
        ? translate('config.summary')
        : h(RowConfig, { form, t: translate }))))
    }

    return {
      inject: ['uiSession', 'sessions', 'slots', 'locale', 'uiWorkspace'],
      apply,
    }
  },
})
