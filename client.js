/**
 * Browser half of the notification center.
 *
 * A reminder is raised whenever a Session gains a pending interaction that waits
 * for the user — an approval request, a structured question, or a plan review.
 * The signal is the public `uiSession.sessionStatus` snapshot, so the plugin
 * needs no waterfall seat and keeps working for Sessions the user is not
 * looking at.
 *
 * Channels:
 * - a frame-wide stack of cards at the top of the window; the Session already on
 *   screen never gets a card, entering a Session clears its cards, and a newer
 *   request stacks on top of the older ones;
 * - one chime per new request;
 * - one operating-system notification per request, only while the window does not
 *   have focus, so a user who walked away still notices.
 *
 * The three switches live in Settings -> Plugins -> Notification center.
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
      'kind.generic': '有新的待处理请求',
      'sessionFallback': '未命名会话',
      'open': '打开会话',
      'dismiss': '忽略',
      'overflow': '还有 {count} 个待处理',
      'config.summary': '顶层卡片、提示音与系统通知',
      'config.popup.label': '顶层卡片',
      'config.popup.description': '会话等待处理时，在窗口顶部显示提醒卡片',
      'config.sound.label': '提示音',
      'config.sound.description': '每个新请求播放一次提示音',
      'config.system.label': '系统通知',
      'config.system.description': '窗口不在前台时发送 Windows 通知（静音，声音由提示音开关控制）',
      'config.loading': '正在读取配置…',
      'config.unavailable': '该条目没有可编辑的配置',
      'config.failed': '保存失败，请重试',
    }

    const en = {
      'kind.approval': 'Approval needed',
      'kind.question': 'Your answer is needed',
      'kind.plan-review': 'Plan awaiting review',
      'kind.generic': 'Action needed',
      'sessionFallback': 'Untitled session',
      'open': 'Open session',
      'dismiss': 'Dismiss',
      'overflow': '{count} more waiting',
      'config.summary': 'Top-layer cards, chime, and system notifications',
      'config.popup.label': 'Top-layer card',
      'config.popup.description': 'Show a reminder card at the top of the window while a session waits for you',
      'config.sound.label': 'Chime',
      'config.sound.description': 'Play one chime for each new request',
      'config.system.label': 'System notification',
      'config.system.description': 'Send a Windows notification while the window is in the background (silent; the chime switch owns the audio)',
      'config.loading': 'Reading configuration…',
      'config.unavailable': 'This entry has no editable configuration',
      'config.failed': 'Could not save; try again',
    }

    const KIND_KEYS = new Set(['approval', 'question', 'plan-review'])

    /* ------------------------------------------------------------------ store */

    const listeners = new Set()

    /**
     * `entries` holds one record per pending interaction, newest first, whether or
     * not it currently renders a card. `mainId` is the Session on screen.
     * @type {{ entries: readonly object[], mainId: string | undefined, pending: number, prefs: { popup: boolean, sound: boolean, system: boolean } }}
     */
    let state = Object.freeze({
      entries: Object.freeze([]),
      mainId: undefined,
      pending: 0,
      prefs: Object.freeze({ popup: true, sound: true, system: true }),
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

    /** Play one short rising chime; best effort when the browser refuses audio. */
    function chime() {
      try {
        const Ctor = window.AudioContext || window.webkitAudioContext
        if (Ctor === undefined) return
        if (audioContext === undefined) audioContext = new Ctor()
        if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {})
        const start = audioContext.currentTime + 0.02
        const notes = [[784, 0, 0.18], [1046.5, 0.16, 0.22], [1318.5, 0.32, 0.34]]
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
.nc-cfg-row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 2px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.nc-cfg-row:first-child { border-top: none; }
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

      function makeEntry(sessionId, interaction) {
        return Object.freeze({
          id: `${sessionId}::${interaction.key}`,
          sessionId,
          key: interaction.key,
          kind: typeof interaction.kind === 'string' ? interaction.kind : 'generic',
          toolName: typeof interaction.toolName === 'string' ? interaction.toolName : undefined,
          title: titleOf(sessionId),
          detail: detailOf(interaction),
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

      /** One OS notification per request, and only while the window is in the background. */
      function maybeSystemNote() {
        if (!state.prefs.system || pageFocused()) return
        let shown = 0
        for (const entry of state.entries) {
          if (shown >= 3) break
          if (entry.dismissed || systemNotified.has(entry.id)) continue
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

      function syncStatus() {
        const snapshot = uiSession.sessionStatus.getSnapshot()
        const pending = new Map()
        for (const [sessionId, status] of snapshot) {
          const interaction = status.pendingInteraction
          if (interaction !== undefined && interaction !== null) pending.set(sessionId, interaction)
        }

        const mainId = mainSessionId()
        // Entering a Session from elsewhere drops its cards for good; a request
        // that merely arrived while that Session was already open keeps only its
        // OS-notification safety net.
        const entered = mainId !== undefined && state.mainId !== undefined && mainId !== state.mainId

        const kept = state.entries.filter((entry) => {
          const interaction = pending.get(entry.sessionId)
          if (interaction === undefined || interaction.key !== entry.key) return false
          if (entered && entry.sessionId === mainId) return false
          return true
        })

        // Every interaction this snapshot introduces, newest last in iteration.
        const additions = []
        for (const [sessionId, interaction] of pending) {
          if (known.get(sessionId) === interaction.key) continue
          if (kept.some(entry => entry.sessionId === sessionId && entry.key === interaction.key)) continue
          additions.push(makeEntry(sessionId, interaction))
        }
        const entries = additions.length === 0
          ? kept
          : [...additions.reverse(), ...kept]
        known = new Map([...pending].map(([sessionId, interaction]) => [sessionId, interaction.key]))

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

        if (additions.length > 0) {
          if (state.prefs.sound) chime()
          maybeSystemNote()
        }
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
          const prefs = Object.freeze({
            popup: value === undefined || value.popup !== false,
            sound: value === undefined || value.sound !== false,
            system: value === undefined || value.system !== false,
          })
          if (prefs.popup === state.prefs.popup
            && prefs.sound === state.prefs.sound
            && prefs.system === state.prefs.system) return
          if (!prefs.system) closeAllSystemNotes()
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
        return h('div', {
          className: 'nc-card',
          style,
          'data-stacked': scrim ? '' : undefined,
          'aria-hidden': scrim ? true : undefined,
        }, [
          h('div', { key: 'icon', className: 'nc-icon' }, icon()),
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
        const visible = current.prefs.popup
          // The Session already on screen owns its own prompt; it never gets a card,
          // and its OS notification remains the only background reminder.
          ? current.entries.filter(entry => !entry.dismissed && entry.sessionId !== current.mainId)
          : []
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

      /**
       * The row page's form body. The Plugins page draws the title, icon, and
       * breadcrumb itself, so this renders the three switches only.
       */
      function RowConfig({ form, t: translate }) {
        const [failed, setFailed] = React.useState(false)
        const tr = translate
        if (form === undefined) return h('div', { className: 'nc-cfg-note' }, tr('config.unavailable'))
        const state = form.state
        if (state.status === 'loading') return h('div', { className: 'nc-cfg-note' }, tr('config.loading'))
        if (state.status === 'unavailable') return h('div', { className: 'nc-cfg-note' }, tr('config.unavailable'))
        const value = state.value ?? {}
        const disabled = state.writable !== true
        const submit = (field) => {
          const next = value[field] === false
          setFailed(false)
          form.mutate([{ op: 'set', path: [field], value: next }], state.revision).then(
            (accepted) => { if (!accepted) setFailed(true) },
            () => { setFailed(true) },
          )
        }
        return h('div', { className: 'nc-cfg' }, [
          h(ConfigRow, {
            key: 'popup',
            label: tr('config.popup.label'),
            description: tr('config.popup.description'),
            checked: value.popup !== false,
            disabled,
            onChange: () => { submit('popup') },
          }),
          h(ConfigRow, {
            key: 'sound',
            label: tr('config.sound.label'),
            description: tr('config.sound.description'),
            checked: value.sound !== false,
            disabled,
            onChange: () => { submit('sound') },
          }),
          h(ConfigRow, {
            key: 'system',
            label: tr('config.system.label'),
            description: tr('config.system.description'),
            checked: value.system !== false,
            disabled,
            onChange: () => { submit('system') },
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
