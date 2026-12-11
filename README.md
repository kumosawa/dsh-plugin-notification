# DSH 通知中心

> [!WARNING]
> **AI 生成声明**
>
> 本仓库的代码、文档和提交信息均由 AI 编码助手生成，属于 [W3C AI Content Disclosure](https://www.w3.org/community/ai-content-disclosure/) 所说的 `ai-generated`：由维护者提出需求、审阅并验收，但不是人工逐行编写。
>
> - 不保证正确性、安全性或适用性，可能存在错误、漏洞或未覆盖的边界情况；
> - 它依赖 DeepSeek Harness 的内部插槽与事件，Harness 升级后可能失效，请在升级前重新验证；
> - 如果你不接受 AI 生成的项目，请直接忽略本仓库，不必投入时间。
>
> 本项目按 MIT 许可「按原样」提供，不附带任何担保。

给 DeepSeek Harness（DSH）Desktop 用的通知插件：当 Agent 的工具授权、提问或计划审阅在等你处理时，以及当 Agent 完成一轮回答时，用**顶层提醒卡片 + 提示音 + 系统通知**三条通道提醒你。适合那种「把任务丢给 Agent、人去做别的事」的场景。

> 给 AI 编码助手：这份 README 面向人类读者。开始改代码前，请先读 [docs/README.md](docs/README.md)，那里维护了架构、行为契约、改动约束、验证步骤和已知的坑。

## 为什么用它

- Agent 被授权提示卡住时，人往往不在电脑前。插件会在窗口顶部弹出提醒卡片，并响一次提示音；窗口不在前台时还会发一条系统通知，离开电脑也能看到。
- 覆盖「等待你处理」的三类事件：工具授权中断、`ask_user_question` 提问、计划审阅；Agent 完成一轮回答时也会提醒。
- 后台会话也会提醒：你在看会话 A 时，会话 B 的请求或回答结束同样会浮出来；点卡片上的「打开会话」直接跳过去。
- 多个提醒以通知中心的方式堆叠，新的在上、旧的缩小下移，悬停展开。
- 开关分两层：三个通道（顶层卡片 / 提示音 / 系统通知）的总开关，加上「对话中断」「对话结束」两类通知各自的三个开关。总开关关闭时独立开关禁用，但不会改动已保存的值。

## 使用

### 环境要求

- DeepSeek Harness Desktop **0.2.2-rc.5**（本插件在这一版上开发和验证；插件会用到 Harness 的客户端插槽，升级后请重新验证）。
- Windows（系统通知用 Electron 的 Notification API，其它平台未验证）。

### 安装

在 DSH 里打开 **设置 → 插件**，点「添加插件」，按提示输入下面任意一种：

- **GitHub 地址**：填本仓库的仓库地址（形如 `https://github.com/<账号>/<仓库>`）。DSH 会拉取仓库并一并安装依赖。
- **本地目录**：先把仓库 `git clone` 到一个固定目录，再填该目录的绝对路径。适合离线使用或需要改代码；本地目录不会自动安装依赖（开发时按 [docs/development.md](docs/development.md) 处理），目录一旦移动，需要重新安装。

安装完成后插件即为启用。在「已安装」里打开「通知中心」，行上的「配置」就是总开关与两类通知的独立开关。

### 提醒行为

| 通道 | 行为 |
|---|---|
| 顶层卡片 | 窗口顶部居中；多个提醒堆叠，新的在上；悬停或键盘聚焦展开全部；当前正在看的会话不弹卡片 |
| 提示音 | 每个新提醒响一次；对话中断是三声升调，对话结束是三声降调（运行时用 Web Audio 合成，无音频文件） |
| 系统通知 | 窗口不在前台时每个提醒一条，只发一次；点击会尝试把窗口带到前台并打开对应会话 |

触发来源分两类：

- **对话中断**：工具授权、`ask_user_question` 提问、计划审阅在等待你处理。
- **对话结束**：会话的 Agent 从运行转为空闲，一轮回答结束。同一轮结束时如果还有待处理的提问，只按「对话中断」提醒，不会重复。

回答结束的特别之处：

- 当前正在看的会话不弹卡片；它也不会在你稍后切走窗口时补发系统通知（回答已经在眼前了）。
- 窗口不在前台时完成的回答会发一条系统通知；切回窗口后不会留下卡片。
- 提示音按「对话结束」的开关播放，包括你正在看的会话。

卡片的操作：

- **打开会话**：跳转到提醒所在的会话，并移除该卡片。
- **忽略**：收起卡片，会话里的请求仍然在等待。
- 等待请求被处理（在会话里回答或取消）后，卡片自动消失；进入某个会话时，该会话的卡片也会被移除。

### 开关

在 **设置 → 插件 → 已安装 → 通知中心 → 行上的「配置」** 里，配置页分三组：

| 组 | 字段 | 默认 | 含义 |
|---|---|---|---|
| 总开关 | `globalPopup` | 开 | 所有类别共用顶层卡片 |
| 总开关 | `globalSound` | 开 | 所有类别共用提示音 |
| 总开关 | `globalSystem` | 开 | 所有类别共用系统通知 |
| 对话结束 | `completionPopup` / `completionSound` / `completionSystem` | 开 | 回答结束时的三条通道 |
| 对话中断 | `popup` / `sound` / `system` | 开 | 等待你处理时的三条通道 |

- 总开关关闭时，对应类别的独立开关变为禁用状态，但**不会修改它们的值**；重新打开总开关后恢复原来的设置。
- 历史配置：旧版本已有的 `popup` / `sound` / `system` 原样作为「对话中断」的三个值；新增的全局开关与「对话结束」开关全部默认打开。

### 升级与卸载

- 升级：在插件页重新安装/更新该组合包。
- 卸载：移除该组合包即可。若之前拨动过开关，profile 的 `cordis.patch.yml` 里会留下一条只含布尔值的覆盖行，删掉 `- id: notification-center` 起的几行即可。

## 开发

### 克隆项目

```powershell
git clone <本仓库> D:\Github\dsh-notification-center
```

### 用 DSH 开发（推荐：创造模式）

1. 在 DSH Desktop 里新建会话，**工作区选择本仓库目录**，模式选 **创造模式（Creator）**。它自带 `dsh-doc` 技能（DSH 插件与组合包开发的权威资料）和只读运行时检查工具（`cordis_inspect_*`），本插件的调试正好依赖这两样。
2. 第一句先让它读文档，再说需求：

   > 先读 docs/README.md，再按它指的顺序读 docs/architecture.md 和 docs/behavior.md。我要新增：<功能描述>。请先给出改动计划（涉及哪条通道、改哪些文件、怎么验证），我确认后再动手改，改完按 docs/development.md 安装和验证。

3. 第一次开发时，它会按 [docs/development.md](docs/development.md) 把本目录装进 DSH 用于预览；之后每次改完，用下面的方式重载即可验收。

### 重载

**设置 → 插件 → 已安装 → 通知中心 → 关闭再打开**该组合包，客户端模块会重新加载，不需要重启应用。

- 改 `client.js` / `index.js`：关闭再打开即可。
- 改 `package.json`（依赖、`dsh.client`、包名）：先在插件页移除再重新安装。

### 不用 AI 开发

1. 浏览器端改 `client.js`，Host 端（配置 schema、启动清理）改 `index.js`。
2. 语法自检：

   ```powershell
   node --check client.js
   node --check index.js
   ```

3. 按上面的「重载」操作一次。
4. 按 [docs/development.md](docs/development.md) 的清单验证：配置页、另一个会话里的卡片、窗口失焦时的系统通知。

### 构建

**没有构建步骤。** `client.js` 是浏览器模块表直接加载的普通 JavaScript，`index.js` 是 Node ESM。改完保存、重载即可。

### 目录结构

```
client.js           浏览器端：提醒卡片、提示音、系统通知、配置页
index.js            Host 端：九个开关的 Config schema + 激活时的旧字段清理
cordis.patch.yml    组合包 patch，声明 notification-center 这一行
package.json        包清单：dsh.bundle.patch 与 dsh.client 在这里
locale/             插件在插件页显示的名称与描述
docs/               项目文档：面向 AI 的维护资料 + 插件详情页文档（DETAIL*）
```

> `docs/DETAIL.md`（中文版 `DETAIL.zh.md`）是插件在「插件详情」页里展示的说明；`docs/` 下的其余文件面向维护者和 AI。

## 已知限制

- 依赖 DSH 的内部插槽与事件（`shell.overlay`、`plugins.row.config`、`uiSession.sessionStatus`、`configForms`），Harness 升级后可能需要适配。
- 卡片画在 Harness 的浮层里（z-index 低于侧栏抽屉），窄窗口打开侧栏抽屉时会盖住卡片。
- 系统通知受 Windows 通知设置与「专注助手」影响；被拦截时只剩提示音。
- 卡片最多显示 5 张，更早的提醒仍可在对应会话里查看。
- 同一会话只保留一个挂起交互，因此「对话中断」在一个会话最多对应一张卡片；「对话结束」在同一会话也只保留最新一轮。
- 「对话结束」靠 Agent 从运行转为空闲判定：当前会话不弹卡片，提示音默认每轮都响；觉得频繁可在「对话结束」组关掉提示音。
- 前台看完的回答不会在之后切走窗口时补发系统通知；失焦补发只针对仍等待处理的对话中断。
- 两张以上卡片同时存在时的堆叠与悬停展开还没有在真实场景中验证过。
- 任务报错、定时任务的通知尚未接入（收集与渲染已拆开，后续事件可以接进同一入口）。

## 隐私

- 插件不收集数据、不做统计、不发任何网络请求。
- 九个开关保存在你本机的 DSH profile 配置里，不随仓库分发。
- 提醒内容（会话标题、工具名、授权原因）只在你本机的界面与系统通知里出现。

## 文档

- [docs/README.md](docs/README.md)：面向 AI 编码助手的入口，含硬约束、改动地图和坑。
- [docs/architecture.md](docs/architecture.md)：运行时结构与数据流。
- [docs/behavior.md](docs/behavior.md)：三条通道的精确行为规则。
- [docs/development.md](docs/development.md)：安装、重载、验证清单与常见错误。
- [docs/decisions.md](docs/decisions.md)：与维护者一起定下的设计决策及理由。
- [docs/upstream-notes.md](docs/upstream-notes.md)：开发时摸清的 DSH 内部事实（含源码位置）。
- [docs/verification.md](docs/verification.md)：已验证/未验证清单与发布前检查。
- [docs/DETAIL.md](docs/DETAIL.md)：插件详情页的说明（英文，中文版 [DETAIL.zh.md](docs/DETAIL.zh.md)）。

## 许可

MIT License，见 [LICENSE](LICENSE)。可以自由使用、修改和分发，但需保留版权声明与许可声明。软件按原样提供，不附带担保。
