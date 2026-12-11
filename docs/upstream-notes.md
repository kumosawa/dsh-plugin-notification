# DSH 内部事实速查

开发时从安装目录读出的接口事实，路径中的 `<DSH>` 指
`<DSH 安装目录>\resources\app.asar\dsh\node_modules\@deepseek-ai`。
DSH 版本 `0.2.2-rc.5`；升级后这些结论要重新核对。

## 客户端插件格式

- 模块入口必须调用 `window.__ModuleLoader__.load({ id: '<包名>', factory(require) { ... } })`，`factory` 返回 `{ inject: ['服务名', ...], apply(ctx) }`。
- 浏览器端只能 `require('react')`（模块表基线），不要 import `@deepseek-ai/dsh-client-*` 的值。
- `package.json` 的 `dsh.client`：`platform: 'web'`、`immediately: true`（启动即加载，不等插槽）、`inject: [<模块 id>...]`（加载顺序依赖）。
- 相关源码：`dsh-client-modules/src/client/manifest.ts`、`dsh-client-modules/src/index.ts`（`orderByModuleGraph`）。

## 挂起交互状态

- `<DSH>/dsh-client-ui-session/src/client/index.ts`：`UiSession.sessionStatus` 是公开的 `HostObservable<ReadonlyMap<SessionId, SessionStatus>>`；`SessionStatus = { running, pendingInteraction, completionUnread }`。
- `running` 是 `boolean | undefined`：`undefined` 表示还没拿到基线；由 `reconcileStatus()` 从会话列表行初始化，之后由 `ctx.remote.$on('api-session/status', ...)` 驱动。首次 `reconcileStatus()` 对已有的 `false` 不会产生 `completionUnread`。
- `completionUnread` 只在「非主会话」观察到 `running → false` 时置位；进入主会话或重新运行时清除。因此它**不能**覆盖「用户正开着该会话但窗口在后台」的完成场景，插件的「对话结束」通知用 `running` 自己比较前后快照。
- `SessionPendingInteractionBase = { key, kind, sessionId }`；审批的 `PendingApproval` 额外有 `toolName`、`callId`、`reason`、`displayReason`、`result`、`answer('allowed-once' | 'rejected')`（`dsh-client-ui-approval/src/client/contract/slots.ts`）。
- 提问的 `PendingQuestion.kind` 为 `'question' | 'plan-review'`，有 `questions: AskUserQuestionItem[]`（`{ id, question, detail?, header?, options? }`），没有 `toolName`（`dsh-client-ui-user-questions/src/client/contract/slots.ts`、`dsh-user-questions/src/types.ts`）。
- `SessionSummary`（`dsh-api-session-controller/src/types.ts`）有 `running`、`origin?: 'subagent'`、`parentSessionId?`；子会话的列表行带 `origin: 'subagent'`，插件据此跳过。
- `ctx.sessions.scopeOf(ctx)` 读的是 scope 标签（`dsh-api-session-controller/src/client/scope.ts`），任何 agentId 都能解析，不依赖会话是否打开。

## Agent 运行状态

- `<DSH>/dsh-api-session-controller/src/index.ts`：`ctx.on('agent/status', ({ agent, status }) => ctx.emit('api-session/status', agent.id, status === 'running'))`。
- `AgentStatus` 只有 `'idle' | 'running'`。`docs/agent-lifecycle.md` 的时序图：一次 `turn/start` 进入 running，`turn/end` 后回 idle；提问/授权等待期间 Driver 仍持有运行中的 turn，因此一轮结束（包括被取消）才是 running → false。
- `api-session/status` 是 `emit` 模式的远程事件，客户端 `ui-session` 已在订阅并投影进 `sessionStatus`；插件不要重复订阅它。

## 审批请求的分发

- `<DSH>/dsh-api-remotes/src/remote-events.ts` 把 `approval/request` 列为 waterfall 转发事件。
- `<DSH>/dsh-api-gateway/src/index.ts` 的 `startRemoteEvent()`：对每个 `client.answers` 的客户端都投递，不区分当前打开的会话；因此后台会话的审批也会到浏览器。
- 同一事件在客户端是 Cordis 瀑布流：`ui-approval` 先注册并等待用户，后注册的监听器不会执行（`dsh-client-ui-approval/src/client/index.ts` 的 `answerApproval`）。**不要**用 `ctx.remote.$on('approval/request')` 做通知。

## 浮层插槽

- `shell.overlay`：`dsh-client-ui-layout/src/client/AppFrame.tsx` 渲染 `.overlayLayer`；`AppFrame.module.css` 中 `.overlayLayer { position:absolute; inset:0; z-index:20; pointer-events:none }`，直接子元素自动 `pointer-events:auto`。
- 侧栏抽屉在窄窗口使用 z-index 70/71，会盖住浮层内容——已知限制。
- 顶部位置用 `--dsh-frame-chrome-top`（Windows 标题栏高度；全屏为 0）；`--dsh-frame-overlay-top` 是给 portal 到 body 的浮层用的，不适用于 frame 内的插槽。

## 插件页配置插槽

- `dsh-client-ui-plugin-manager/README.zh.md`「配置页」一节 + `src/client/slot-contract.ts`。
- 三个插槽：`plugins.item`（官方插件，list）、`plugins.bundle.config`（按包名，keyed）、`plugins.row.config`（按 `<包名>#<行 id>`，keyed）。
- 注册选项 `{ key, locale }`；owner props 为 `{ view: 'summary' | 'page', form?: ConfigPageForm }`，其中 `ConfigPageForm = { state: ConfigFormSnapshot, mutate(ops, expectedRevision) }`。
- 页面负责画标题、图标、面包屑；插件只渲染表单主体。
- `dsh-client-ui-plugin-manager/src/client/config-ledger.ts` 从这三个插槽收集有哪些可配置项——**没有注册就没有「配置」控件**。

## 配置表单

- `dsh-client-ui-settings/src/client/config-form.ts`：`configForms.get(entryId)` 返回 `{ getSnapshot, subscribe, mutate, set, unset }`。
- 快照：`{ status: 'loading' | 'ready' | 'unavailable', value, base, user, revision, writable }`。
- 写入路径：`mutate` → `ctx.remote.settings` → Host `dsh-settings` 的 `write()` → `configEditor.edit()` 写进 profile 的 `cordis.patch.yml`。
- `dsh-settings/src/index.ts` 的 `write()`：只接受 `.volatile()` 字段；`describe()` 只为有 volatile 字段的条目生成表单。
- 命名空间 = Loader 行 id；`configEditor.edit` 只有在 `next` 与继承层深相等时才删除覆盖行——volatile 值会让这个比较通常不成立，所以覆盖行会保留。
- 检查 schema：`cordis_inspect_query` 的 `Config.listConfigs`（按包名过滤，或取 `entry`）。

## Electron 通知

- `<DSH>/lib/main.js` 的 `installMicrophonePermissions`：`setPermissionCheckHandler` 对非 media 权限返回 true，`setPermissionRequestHandler` 对非 media 回调 true → 渲染进程 `new Notification()` 可用。
- 主进程自己也用 Electron `Notification`（`Notification.isSupported()`）做更新提示，说明运行时支持系统通知。
- 渲染进程 Notification 的 `tag` 不要用长字符串（会话 id 拼接会被 Windows 丢弃）；当前实现不设 `tag`。

## 安装与重载

- `plugin_manager install_bundle` 对本地目录执行 pnpm `add`，记录为 `link:`；**不会安装该目录自己的依赖**。
- `set_bundle` 关闭/启用组合包会重载 Loader 与客户端模块图；这也是改完代码后的重载手段。
- 工具：`dsh-agent-preset/skills/dsh-doc` 是 DSH 官方的插件开发文档技能，创造模式自带。

## 读取 asar

- 普通 `node` / `rg` / `ls` 无法读 `app.asar`；用 Electron 的 Node 模式（`ELECTRON_RUN_AS_NODE=1`）执行 `-e` 脚本，fs 才认识 asar（示例见 [development.md](development.md#读取-dsh-安装里的源码)）。
- 搜索时逐文件 `readFileSync` 再按行匹配；大文件先 `statSync` 跳过大文件，避免一次读入整个包。
