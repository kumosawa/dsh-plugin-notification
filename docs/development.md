# 开发与验证

## 环境

- DSH Desktop `0.2.2-rc.5`（Windows）。
- 不需要 Node 全局环境来运行插件；`client.js` / `index.js` 都是直接加载的 ESM/JS，无构建步骤。做语法自检时用任意 Node 18+ 即可。
- 仓库是本地目录（`link:`）安装，**路径要固定**；移动仓库后需重新在插件页安装。

## 首次准备

1. 依赖：在仓库根目录运行 `pnpm install`。本地目录是 `link:` 安装，pnpm 不会替它装依赖；不装会报 `Cannot find package '@deepseek-ai/schemastery'`。
2. 安装组合包：设置 → 插件 → 添加 → 填本仓库绝对路径。
3. 确认 Host 行激活：设置 → 插件 → 已安装 → 通知中心，行状态应为启用；若显示失败，多半是 schemastery 没解析到。

## 每次改动的重载

| 改动 | 重载方式 |
|---|---|
| `client.js` | 设置 → 插件 → 已安装 → 通知中心 → 关闭再打开组合包（客户端模块随之重新加载） |
| `index.js`（含 Config schema） | 同上 |
| `package.json`（依赖、dsh.client、包名） | 移除组合包再重新安装 |
| `locale/*.json`、`docs/DETAIL*` | 重新打开插件页 / 插件详情页即可 |
| `cordis.patch.yml`（行 id） | 移除再安装 |

重载组合包会让浏览器端模块重新执行，内存里的 `known` / `systemNotified` 清空，现存挂起交互会被重新计为新事件（会再响一次）。验证时注意区分「重载副作用」和「真实重复」。

## 验证清单

改完至少跑一遍：

1. **语法**：`node --check client.js`、`node --check index.js`；JSON 文件用 `node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"`。
2. **配置页**：设置 → 插件 → 已安装 → 通知中心 → 行上的「配置」，三个开关在、能拨动；拨动后 profile 的 `cordis.patch.yml` 出现 `notification-center` 覆盖行。
3. **卡片**：切到另一个会话，让 Agent 用 `ask_user_question` 提问，确认顶部出现卡片、有提示音；点「打开会话」能跳回且卡片消失。
4. **当前会话抑制**：停留在提问所在会话时，不应出现卡片。
5. **系统通知**：把 DSH 窗口最小化或切到别的应用，再触发一次提问，确认 Windows 通知出现一次；恢复/再最小化不应重复。
6. **开关生效**：关掉 `popup` 后不再出现卡片；关掉 `sound` 后无提示音；关掉 `system` 后失焦不再有系统通知（已发出的不会撤回）。
7. **插槽注册**（可选，需运行时检查工具）：`cordis_inspect_query` 查询 Client Slots 的 `shell.overlay` 与 `plugins.row.config`，确认 `notification-center` 与 `@local/notification-center#notification-center` 为 active。

没有浏览器控制时，只能做到 1、2、7 与用户口头反馈；不要在没有证据时写「已验证」。

## 常见错误

| 现象 | 原因 | 处理 |
|---|---|---|
| 设置里没有「配置」 | 没有注册 `plugins.row.config`，或键不匹配 `<包名>#<行 id>` | 检查客户端注册与 patch 行 id；重载组合包 |
| Host 行 failed：`Cannot find package '@deepseek-ai/schemastery'` | 本地目录安装不装依赖 | 复制 vendored 依赖或 `pnpm install`，再重载 |
| 改了 `client.js` 但行为没变 | 组合包没重载 | 关闭再打开组合包 |
| 配置页字段不对 | 旧 schema 还在 | 重载组合包；确认 `pruneStale` 清掉了旧字段 |
| 系统通知不出现 | 窗口其实仍有焦点；或 Windows 通知被专注助手拦截；或 `Notification.permission` 被拒 | 先确认失焦；再查系统通知设置 |
| 卡片被侧栏抽屉盖住 | `shell.overlay` 的 z-index 20 低于抽屉的 70/71 | 已知限制，窄窗口收起抽屉即可 |
| 页面加载后整插件不工作 | 客户端模块因依赖的客户端模块未加载而被跳过 | 确认 `package.json` 的 `dsh.client.inject` 里列出的模块都存在 |

## 读取 DSH 安装里的源码

DSH 的源码在 `app.asar` 里，普通 `node` / `rg` / `ls` 读不了。用 Electron 的 Node 模式（`ELECTRON_RUN_AS_NODE=1`）执行脚本，fs 才认识 asar：

```powershell
$env:ELECTRON_RUN_AS_NODE = '1'

# 列目录
& "$env:DSH_NODE_EXECUTABLE" -e "console.log(require('node:fs').readdirSync(process.argv[1]))" `
  "<...>\app.asar\dsh\node_modules\@deepseek-ai\dsh-client-ui-approval\src"

# 在文件里搜一行（打印行号）
& "$env:DSH_NODE_EXECUTABLE" -e "const t=require('node:fs').readFileSync(process.argv[1],'utf8');t.split(/\r?\n/).forEach((l,i)=>{ if (l.includes(process.argv[2])) console.log(i+1, l.slice(0,200)) })" `
  "<...>\dsh-api-remotes\src\remote-events.ts" "approval/request"
```

`$env:DSH_NODE_EXECUTABLE` 只在 DSH 的 Agent 会话里自带；在普通终端里把它指向 Desktop 安装目录下的 `DeepSeek Harness.exe`。批处理包装会经 `cmd` 再解析一次参数，正则里避免 `|`、`()` 等字符。

## 发布前

- 更新 [verification.md](verification.md) 的已验证清单与日期。
- 若行为变化，同步 `docs/behavior.md`、`docs/DETAIL.md`、`docs/DETAIL.zh.md`、根 README 的「已知限制」。
- 检查没有把个人路径、SID、profile 内容带进提交：`git grep -n "C:\\\\Users"`、`git grep -n "AppData"`。
