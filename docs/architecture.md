# 架构

插件是一个本地组合包（bundle），包含一个 Host 行和一个浏览器半区。它不新增 Host 服务，也不发网络请求。

## 组成

```
package.json
  dsh.bundle.patch → cordis.patch.yml → 插入行 id: notification-center
  dsh.client       → 浏览器模块 client.js（platform: web, immediately: true）
index.js           Host 半区：Config schema（九个开关）+ 激活时清理旧字段
client.js          浏览器半区：
                    - 订阅 uiSession.sessionStatus，维护挂起交互与回答结束记录
                    - 在 shell.overlay 渲染卡片堆
                    - Web Audio 提示音
                    - Electron Notification 系统通知
                    - 注册 plugins.row.config，渲染总开关 + 两类通知的独立开关
locale/*.json      插件页显示的名称与描述（meta.title/description/detail）
docs/*              本目录：维护资料
docs/DETAIL*.md     插件详情页的说明
index.js 与 client.js 的职责见下
```

## 运行时数据流

```
Host: agent/status（running / idle）
        │  由 dsh-api-session-controller 转成 api-session/status
        ▼
Client: ui-session 把 running、pendingInteraction、completionUnread 投影成
        uiSession.sessionStatus（公开的 HostObservable<Map<SessionId, SessionStatus>>）
        │  每个 SessionStatus: { running, pendingInteraction, completionUnread }
        ▼
notification-center: syncStatus()
        ├─ 新出现的 pendingInteraction → 生成 interrupt entry
        ├─ running 从 true 变 false（且同一快照没有 pendingInteraction）
        │     → 生成 completion entry（子会话与列表外会话跳过）
        ├─ 提示音（每类新事件在同一个快照里最多响一次）
        ├─ 系统通知（仅失焦、每 entry 一次、systemNotified 去重）
        └─ 卡片堆（过滤 dismissed、当前主会话、被 suppress 的回答结束）→ shell.overlay
```

关键点：插件**不参与**审批瀑布流，也不直接订阅 `agent/status`，只观察 UI 已经把挂起交互和运行状态投影出来的公开快照。这样不会和审批 UI 抢答，也不受监听器注册顺序影响。

回答结束的判定：

- `running` 的 `undefined` 表示还没有基线，`true → false` 才是本轮结束；首次加载时已经是 `false` 的会话不会补报。
- 同一快照里如果该会话还有 `pendingInteraction`（例如一轮结束时向用户提问），按「对话中断」提醒，跳过「对话结束」。
- 当前主会话的回答结束会记录，但 `card: false`：不弹卡片，也不会在用户切到别的会话后突然浮出来；只保留声音/系统通知通道。

## 浏览器半区结构（client.js）

- 模块级 store：`state = { entries, mainId, pending, prefs }`，用 `useSyncExternalStore` 订阅。
- `entries`：每个提醒一条记录，新的在前。公共字段 `{ id, order, category, sessionId, kind, title, detail, dismissed }`；`category` 是 `interrupt` 或 `completion`。中断 entry 还有 `key`、`toolName`；回答结束 entry 还有 `card`、`background`。
- `syncStatus()`：
  - 用 `known`（sessionId → interaction.key）识别新出现的中断；
  - 用 `knownRunning`（sessionId → boolean）识别 `true → false` 的回答结束；
  - 读取主会话（`retainedBy.mainView > 0`）判断是否「进入会话」，并清理该会话的 entry；
  - 会话重新运行或出现挂起交互时，删除旧的回答结束 entry。
- `prefs`：从 `ctx.configForms.get('notification-center')` 读取并订阅；表单不可用或还没加载时按默认值（九个开关全开）。结构是 `{ global: {...}, interrupt: {...}, completion: {...} }`，通道生效条件是 `prefs.global[channel] && prefs[category][channel]`。
- `CardStack`：取未忽略、非当前主会话、通道生效、且 `card !== false` 的 entries，最多 5 张；悬停/聚焦展开，其余时间堆叠。
- `RowConfig`：`plugins.row.config` 页面，读同一份 `configForms` 快照，渲染三组开关：
  - 总开关：`globalPopup` / `globalSound` / `globalSystem`；
  - 对话结束：`completionPopup` / `completionSound` / `completionSystem`；
  - 对话中断：`popup` / `sound` / `system`。
  总开关关闭时，对应类别的三个开关只设 `disabled`，点击不会写回，值保持不变。

## 配置流

```
index.js  Config = z.object({
  globalPopup, globalSound, globalSystem,
  popup, sound, system,                     // 旧键，继续表示「对话中断」
  completionPopup, completionSound, completionSystem,
})                                          // 全部 .volatile()
    │  dsh-settings 把该行投影成 settings 命名空间（命名空间 = 行 id）
    ▼
profile/cordis.patch.yml 的覆盖行（首次拨动开关后出现）
    ▼
客户端 ctx.configForms.get('notification-center') → state.value → prefs
```

- 历史值处理：旧版本的覆盖行只有 `popup` / `sound` / `system`，新 schema 继续接受这三个键，因此升级后它们自然成为「对话中断」的三个状态，不需要迁移代码，也不会丢值。
- 新增的六个键在 schema 里默认 `true`：总开关全部打开，「对话结束」也默认打开。用户没有覆盖行时，九个值都取默认。
- 只有 `.volatile()` 字段能通过配置页写入（dsh-settings 的 `write()` 强制校验）。
- 覆盖行在值等于默认值时**不会**自动删除（volatile 字段的已知行为）；它固定保存用户拨动过的字段，不随使用增长。
- `index.js` 的 `pruneStale` 在激活时删除不属于当前 schema 的旧字段，防止 schema 变更后堆积。

## 页面注册

- 卡片：`ctx.slots.inject('shell.overlay', () => ctx.slots.register({ id: 'notification-center', order: 40 }, CardStack))`。
- 配置页：`ctx.slots.inject('plugins.row.config', () => ctx.slots.register({ key: '@local/notification-center#notification-center', locale: 'notification-center' }, ...))`。
  该 slot 只在设置→插件页面挂载时存在，`inject` 会等待；组合包关闭时注册随之消失，因此关闭的插件不显示「配置」。

## 依赖

Host 半区 `import z from '@deepseek-ai/schemastery'`。从 GitHub 安装时 pnpm 会一并安装它；从本地目录安装（`link:`）时不会，开发者需要先在仓库根目录 `pnpm install`。`node_modules/` 被 `.gitignore` 排除。
