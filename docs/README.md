# 项目文档（面向 AI 维护者）

本目录是 `@local/notification-center` 的维护资料。人类读者请从根目录 [README.md](../README.md) 开始。

## 这个项目是什么

一个安装进 DSH Desktop 的本地组合包（bundle），给 Agent 的「等待你处理」和「回答结束」事件做提醒：

- 浏览器端 `client.js`：顶层卡片、提示音、Windows 系统通知、插件配置页；
- Host 端 `index.js`：九个开关的 `Config` schema，以及激活时清理旧字段；
- 二者通过 DSH 的 profile 配置和客户端 `configForms` 连接。

## 阅读顺序

1. [architecture.md](architecture.md)：运行时结构、数据流、每个文件负责什么。
2. [behavior.md](behavior.md)：三条通道的精确行为规则（改任何交互前必读）。
3. [development.md](development.md)：安装、重载、验证、常见错误。
4. [upstream-notes.md](upstream-notes.md)：用到的 DSH 内部接口与源码位置。
5. [decisions.md](decisions.md)：已定的设计决策，改动与这些决策冲突时先和用户确认。
6. [verification.md](verification.md)：已验证 / 未验证清单，发布前必看。

## 硬约束（改代码前先确认不会破坏）

- **不导入 DSH 客户端包**。浏览器端只能用模块表里的 `react`，其余全部手写；样式只用主题 token（`--dsw-alias-*`、`--dsh-frame-*`）。
- **信号来源是 `ctx.uiSession.sessionStatus`**。不要改成订阅 `approval/request` 瀑布流：客户端审批 UI 先注册，后注册的监听器永远收不到（见 upstream-notes）。「回答结束」用同一快照里的 `status.running` 从 `true` 变 `false` 判定；同一快照里还有 `pendingInteraction` 时按「对话中断」处理，不重复算回答结束。
- **配置只有九个布尔项**：总开关 `globalPopup` / `globalSound` / `globalSystem`，对话中断 `popup` / `sound` / `system`（沿用旧键，历史值自动归入这一类），对话结束 `completionPopup` / `completionSound` / `completionSystem`。全部必须是 `.volatile()`。不要往配置里写按会话/按事件的状态。
- **通道是否生效 = 总开关 && 类别开关**。总开关关闭时 UI 把对应类别开关设为 `disabled`，但**不允许顺手写回类别值**——这是需求方明确要求的历史数据语义。
- **旧键不迁移**：`popup` / `sound` / `system` 保持原键原义，表示「对话中断」的三个状态；新增键默认全开。不要为了整齐把旧键改名，否则要写迁移并承担丢值风险。
- **三个键必须一致**：`package.json` 的包名、`cordis.patch.yml` 的行 id、`plugins.row.config` 的键 `<包名>#<行 id>`、以及 settings 命名空间（行 id）。改名要四处一起改。
- **当前会话不弹卡片**；进入会话要移除该会话的卡片。这是用户明确要求的行为。「对话结束」同样不给当前会话补卡片。
- **每个事件只响一次提示音、只发一次系统通知**；系统通知只在窗口失焦时发。回答结束的提示音每轮都响（含当前会话），卡片的抑制不影响声音。前台看完的回答不应在之后失焦时补发系统通知（`background` 标记）。
- 改动后按 [development.md](development.md) 的清单验证；没有验证过的行为不要写进文档说「已验证」。

## 改动地图

| 想改什么 | 去哪里 |
|---|---|
| 卡片外观、文案、按钮 | `client.js` 的 `Card` / `CardStack` / `STYLES` |
| 卡片出现/消失/堆叠规则 | `client.js` 的 `syncStatus`、`mainSessionId`、`entered` 判定 |
| 回答结束的判定 | `client.js` 的 `syncStatus`（`knownRunning`、`completed`、`makeCompletionEntry`） |
| 提示音 | `client.js` 的 `chime()` |
| 系统通知 | `client.js` 的 `showSystemNote`、`maybeSystemNote`、`systemNotified` |
| 配置页三组开关 | `client.js` 的 `RowConfig` / `ConfigRow` / `ConfigGroup` 与 `plugins.row.config` 注册 |
| 开关的 schema 与默认值 | `index.js` 的 `Config`，同时改 `FIELDS` 与 `RowConfig` 的字段 |
| 插件在插件页的名称/描述 | `locale/en.json`、`locale/zh.json` 的 `meta` |
| 插件详情页 | `docs/DETAIL.md`、`docs/DETAIL.zh.md` |

## 最容易踩的坑

- 本地目录是 `link:` 安装，**pnpm 不会为它装依赖**。`@deepseek-ai/schemastery` 缺失时 Host 行会 `failed to import`，整个插件不激活。在仓库根目录跑一次 `pnpm install` 补齐。
- 改完 `client.js` **必须重载组合包**（设置页关闭再打开，或 `plugin_manager` 的 `set_bundle` 开关一次），页面不会自动热更。
- 改 `Config` schema 后要重载才能看到新的配置页字段；旧字段由 `index.js` 的 `pruneStale` 清理。
- 开关写入是逐字段 `mutate`：切换总开关只写总开关字段，**不要**在同一个操作里改动类别字段，否则会破坏「总开关不动类别值」的约定。
- 回答结束依赖 `running` 的前后快照比较：`knownRunning` 必须每次同步都更新；不要在首次加载时把已有的 `false` 当成刚结束（会误报历史回答）。
- 系统通知的 `tag` 不能用长字符串（会话 id 拼出的 tag 会让 Windows 丢弃通知）；当前实现故意不设 `tag`。
- 浏览器端拿不到宿主打开的页面状态时，`document.hasFocus()` 在最小化后为 false；系统通知的重置靠 `systemNotified` 集合，不要只看 `systemNote` 是否还在。
- DSH 的插件页**不会**从 Config schema 自动生成表单，必须注册 `plugins.row.config`。
