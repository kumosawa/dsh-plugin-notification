# 架构

插件是一个本地组合包（bundle），包含一个 Host 行和一个浏览器半区。它不新增 Host 服务，也不发网络请求。

## 组成

```
package.json
  dsh.bundle.patch → cordis.patch.yml → 插入行 id: notification-center
  dsh.client       → 浏览器模块 client.js（platform: web, immediately: true）
index.js           Host 半区：Config schema（popup/sound/system）+ 激活时清理旧字段
client.js          浏览器半区：
                    - 订阅 uiSession.sessionStatus，维护 pending 记录
                    - 在 shell.overlay 渲染卡片堆
                    - Web Audio 提示音
                    - Electron Notification 系统通知
                    - 注册 plugins.row.config，渲染三个开关
locale/*.json      插件页显示的名称与描述（meta.title/description/detail）
docs/*              本目录：维护资料
docs/DETAIL*.md     插件详情页的说明
index.js 与 client.js 的职责见下
```

## 运行时数据流

```
Host: approval/request 或 user-questions/request（瀑布流）
        │  由 dsh-client-ui-approval / ui-user-questions 占用
        ▼
Client: 各自的 PendingApproval / PendingQuestion 注册进 uiSession 的 pending domain
        ▼
Client: uiSession.sessionStatus（公开的 HostObservable<Map<SessionId, SessionStatus>>）
        │  每个 SessionStatus: { running, pendingInteraction, completionUnread }
        ▼
notification-center: syncStatus()
        ├─ 新出现的 pendingInteraction → 生成 entry（id = sessionId::interaction.key）
        ├─ 提示音（每次新出现一次）
        ├─ 系统通知（仅失焦、每 entry 一次、systemNotified 去重）
        └─ 卡片堆（过滤 dismissed 与当前主会话）→ shell.overlay
```

关键点：插件**不参与**审批瀑布流，只观察 UI 已经把挂起交互投影出来的状态。这样不会和审批 UI 抢答，也不受监听器注册顺序影响。

## 浏览器半区结构（client.js）

- 模块级 store：`state = { entries, mainId, pending, prefs }`，用 `useSyncExternalStore` 订阅。
- `entries`：每个挂起交互一条记录 `{ id, sessionId, key, kind, toolName, title, detail, dismissed }`，新的在前。
- `syncStatus()`：把 `sessionStatus` 快照与 `known`（sessionId → interaction.key）做差，得到新出现/消失；同时读取主会话（`retainedBy.mainView > 0`）判断是否「进入会话」。
- `prefs`：从 `ctx.configForms.get('notification-center')` 读取并订阅；表单不可用或还没加载时按默认值（三个 true）。
- `CardStack`：取 `entries` 中未忽略、且不是「当前主会话」的条目，最多 5 张；悬停/聚焦展开，其余时间堆叠。
- `RowConfig`：`plugins.row.config` 页面，读同一份 `configForms` 快照，拨动开关时用 `mutate([{op:'set', path:[field], value}], revision)` 写回。

## 配置流

```
index.js  Config = z.object({ popup, sound, system })   // 全部 .volatile()
    │  dsh-settings 把该行投影成 settings 命名空间（命名空间 = 行 id）
    ▼
profile/cordis.patch.yml 的覆盖行（首次拨动开关后出现）
    ▼
客户端 ctx.configForms.get('notification-center') → state.value → prefs
```

- 只有 `.volatile()` 字段能通过配置页写入（dsh-settings 的 `write()` 强制校验）。
- 覆盖行在值等于默认值时**不会**自动删除（volatile 字段的已知行为）；它固定三个布尔值。
- `index.js` 的 `pruneStale` 在激活时删除不属于当前 schema 的旧字段，防止 schema 变更后堆积。

## 页面注册

- 卡片：`ctx.slots.inject('shell.overlay', () => ctx.slots.register({ id: 'notification-center', order: 40 }, CardStack))`。
- 配置页：`ctx.slots.inject('plugins.row.config', () => ctx.slots.register({ key: '@local/notification-center#notification-center', locale: 'notification-center' }, ...))`。
  该 slot 只在设置→插件页面挂载时存在，`inject` 会等待；组合包关闭时注册随之消失，因此关闭的插件不显示「配置」。

## 依赖

Host 半区 `import z from '@deepseek-ai/schemastery'`。从 GitHub 安装时 pnpm 会一并安装它；从本地目录安装（`link:`）时不会，开发者需要先在仓库根目录 `pnpm install`。`node_modules/` 被 `.gitignore` 排除。
