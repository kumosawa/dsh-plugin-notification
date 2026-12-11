# 行为规则

本文是三条提醒通道的精确行为。改交互前先读这一节，改完同步更新这里和 `docs/DETAIL*.md`。

## 触发源

任一会话出现「等待用户处理」的挂起交互时触发，共三类：

| `interaction.kind` | 来源 | 卡片标题 |
|---|---|---|
| `approval` | 工具/沙箱授权中断 | 需要你的授权 |
| `question` | `ask_user_question` | 等待你的回答 |
| `plan-review` | 计划模式审阅 | 计划等待审阅 |

其它 kind 走 `kind.generic`（有新的待处理请求）。

## 顶层卡片

- 位置：窗口顶部居中，画在 `shell.overlay`（z-index 20）。使用 `top: calc(var(--dsh-frame-chrome-top, 0px) + 12px)`。
- 进入条件：`!dismissed && sessionId !== mainId`，其中 `mainId` 是 `retainedBy.mainView > 0` 的会话（当前正在看的那个）。
  - 当前会话不弹卡片：它的审批界面已经在用户面前。
  - 后台会话、以及窗口失焦时当前会话的请求，都会形成卡片。
- 堆叠：最多 5 张。未展开时第 1 张正常排版，其余绝对定位、每张下移 14px、缩放 2%/张、z-index 递减，只露出边缘。
- 展开：`mouseenter`、键盘 `focus`（进入堆内）展开；`mouseleave`、焦点离开堆时收起。展开后按正常文档流纵向排列（间距 8px）。
- 关闭：
  1. 点「忽略」→ 该条 `dismissed = true`，卡片消失；会话里的请求仍然在等，不会再为它弹卡片或补发系统通知。
  2. 点「打开会话」→ `uiWorkspace.openSession(sessionId)`，并移除该会话的所有卡片。
  3. 请求被处理/取消 → `sessionStatus` 不再包含它，条目被移除。
  4. 用户进入该会话（主会话切换为它）→ 该会话的条目被移除。
- 文本：标题按 kind；元信息是会话显示名 + 可选的工具名 chip；正文优先 `displayReason`（本地化），其次 `questions[0].question`（提问），最后 `reason`；`-webkit-line-clamp: 2`。
- 超过 5 条时底部显示「还有 N 个待处理」，`N` 不含当前 5 张。
- 无障碍：常驻一个视觉隐藏的 `role="status" aria-live="polite"` 区域，播报最新一张卡的「标题 · 会话名」；被覆盖的旧卡设 `aria-hidden` 且按钮 `tabIndex=-1`，展开后恢复。
- 减少动态：`prefers-reduced-motion` 下关闭过渡。

## 提示音

- 每个新出现的交互响一次（同一快照里出现多个也只响一次）。
- 由 Web Audio 合成三音上行（784 / 1046.5 / 1318.5 Hz，总长约 0.66s），不依赖音频文件。
- 受 `prefs.sound` 控制。即使 `popup` 关闭或卡片被会话抑制，提示音照常播放（用户的约定：声音与卡片互相独立）。
- AudioContext 首次使用时创建；被浏览器挂起时尝试 `resume()`，失败也不影响卡片。

## 系统通知

- 条件：`prefs.system` 为真且页面当前未获得焦点（`document.hidden`、`visibilityState !== 'visible'` 或 `!hasFocus()` 任一成立）。
- 时机：
  1. 新交互出现时窗口已失焦；或
  2. 交互出现时窗口在前台，用户之后才切走（`blur` / `visibilitychange` 时补发）。
- 去重：`systemNotified: Set<entryId>`，每个 entry 只发一次；`systemNotes: Map<entryId, Notification>` 只用于关闭。最小化/恢复不会重复。
- 内容：标题按 kind，正文为「会话名 · [工具名] · 详情」截断 220 字；`silent: true`（声音由提示音开关负责）。
- 点击：`window.focus()` + 打开对应会话。
- 关闭：entry 消失、被忽略、或 `system === false` 时关闭对应通知。
- 不设置的属性：`tag`。会话 id 拼出的 tag 过长会让 Windows 丢弃通知；代价是同一时刻可能有多条通知，由 `systemNotes` 管理关闭。
- 失败处理：`Notification` 构造抛错或权限被拒时返回 false，**不**标记已通知，之后失焦会重试。

## 配置

- 三个 `.volatile()` 布尔项，默认全开；命名空间是行 id `notification-center`。
- 配置页由插件自己注册（`plugins.row.config`），拨动即写回，无保存按钮。
- 写入失败（被拒绝/传输错误）时页面显示一行「保存失败，请重试」。
- 持久化：首次拨动后 profile 的 `cordis.patch.yml` 出现一条三布尔覆盖行；回到默认值不会自动删除；卸载后需手动删除。

## 启动与重载

- `immediately: true`，随组合包加载即注册卡片与配置页。
- 重载组合包会让模块重新执行：`known`、`systemNotified` 等内存状态清空，已存在的挂起交互会被当作「新出现」再响一次。这是已知且可接受的副作用。
