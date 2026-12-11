# 验证状态

最后更新：2026-12-11，DSH Desktop `0.2.2-rc.5`，Windows。

## 已验证

| 项 | 方式 | 结果 |
|---|---|---|
| Host 行激活、Config schema 暴露 | `cordis_inspect_query` → `Config.listConfigs`（`include:notification-center`） | 三个 volatile 布尔项，默认 true |
| 浏览器端插槽注册 | Client Slots Inspect：`shell.overlay` occupant `notification-center`、`plugins.row.config` key `@local/notification-center#notification-center` | active |
| 提示音 | 真实提问事件，维护者确认听到 | 每次新请求一次 |
| 后台会话出现卡片 | 维护者切到另一会话，Agent 发起提问 | 卡片出现，点「打开会话」跳转并消失 |
| 当前会话不弹卡片 | 维护者停留在提问所在会话 | 无卡片（符合约定） |
| 系统通知 | 最小化/失焦时触发提问 | 收到一条 Windows 通知；恢复窗口不重复 |
| 系统通知点击 | 维护者点击通知 | 打开对应会话（维护者确认） |
| 配置页出现 | 设置 → 插件 → 已安装 → 通知中心 → 配置 | 三个开关可拨动 |
| 配置写入 | 拨动后检查 profile `cordis.patch.yml` | 出现 `notification-center` 覆盖行，三个布尔值 |

## 未验证 / 需要留意

- **多卡堆叠与悬停展开**：只在单卡场景验证过；两张以上卡片同时存在时的视觉与交互未实测。
- **浅色/深色主题对比度**：未做视觉检查；样式只用主题 token，但对比度未测量。
- **系统通知点击后是否真的抢到前台**：维护者确认能打开会话，抢焦点行为由系统决定。
- **窄窗口侧栏抽屉遮挡**：推断自 CSS（抽屉 z-index 70/71 > 浮层 20），未实测。
- **macOS / Linux**：系统通知通道未验证；插件只在 Windows 上使用过。
- **DSH 升级兼容**：依赖 `uiSession.sessionStatus`、`plugins.row.config`、`configForms`、`shell.overlay`，升级后需重新验证。

## 发布前清单

1. `node --check client.js`、`node --check index.js`。
2. 安装后确认 Host 行 active、配置页存在、三个开关可写。
3. 用一次真实提问验证卡片 + 声音；最小化验证系统通知只发一次。
4. 更新本文件的「已验证」日期。
5. `git grep -n "C:\\\\Users"`、`git grep -n "AppData"` 确认没有个人路径。
6. 确认没有提交 `node_modules/`、`.acl-reports/`、`_probe.txt`。
