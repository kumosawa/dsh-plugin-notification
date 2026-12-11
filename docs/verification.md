# 验证状态

最后更新：2026-12-11，DSH Desktop `0.2.2-rc.5`，Windows。

## 已验证

| 项 | 方式 | 结果 |
|---|---|---|
| 语法 | `node --check client.js`、`node --check index.js`、JSON 解析 | 通过 |
| Host 行激活、Config schema 暴露 | `cordis_inspect_query` → `Config.listConfigs`（`include:notification-center`） | 九个 `.volatile()` 布尔项，默认全为 `true` |
| 浏览器端插槽注册 | Client Slots Inspect：`shell.overlay` occupant `notification-center`、`plugins.row.config` key `@local/notification-center#notification-center` | active |
| 旧配置兼容 | profile 的 `cordis.patch.yml` 覆盖行保留 `popup: true`、`sound: true`、`system: false`；新 schema 接受这三个键 | 旧键未丢失，不需要迁移 |
| 配置页结构（无头） | 以假 React/DOM 调用 `plugins.row.config` 页面渲染 | 三组九个开关；全局组 `popup` 关闭时，「对话结束」与「对话中断」的顶层卡片开关为 `disabled`，`aria-checked` 仍为原值 |
| 历史值映射（无头） | 用旧值 `{popup:true,sound:true,system:false}` 渲染/驱动 | 「对话中断」的系统通知为关；总开关与「对话结束」全开 |
| 回答结束判定（无头） | 驱动 `sessionStatus.running` 快照 `true → false` | 主会话只响提示音、不弹卡片；后台会话生成卡片；重新运行删除旧回答结束记录 |
| 类别/总开关门控（无头） | 切换 `globalPopup`、`completionSound`、`system` 等 | 卡片、提示音、系统通知都按「总开关 && 类别开关」生效；总开关关闭不改变类别值 |
| 回答结束系统通知（无头） | 失焦时触发回答结束 | 发一条「对话结束」系统通知；旧 `system: false` 不影响「对话结束」的系统通知 |
| 提示音方向 | 代码检查 `client.js` 的 `RISING_NOTES` / `FALLING_NOTES` 与两处调用 | 中断仍然是三声升调；回答结束改为同音高反向的三声降调 |
| 提示音方向（真实） | 维护者在真实会话中触发一次提问，再结束一轮回答 | 确认中断仍是原三声升调，回答结束是三声降调，两者可直接区分 |
| 回答结束（真实） | 维护者在当前会话直接结束一轮回答 | 只响降调提示音、不弹卡片（符合当前会话约定） |
| 后台会话出现卡片 | 旧版本真实事件验证 | 卡片出现，点「打开会话」跳转并消失（本次改动后未重测） |
| 当前会话不弹卡片 | 旧版本真实事件验证 | 无卡片（本次改动后未重测） |
| 系统通知 | 旧版本最小化/失焦时触发提问 | 收到一条 Windows 通知；恢复窗口不重复（本次改动后未重测） |
| 系统通知点击 | 旧版本点击通知 | 打开对应会话（维护者确认，本次改动后未重测） |
| 配置页出现 | 旧版本设置入口 | 三个开关可拨动（本次已由无头渲染覆盖新结构，真实页面待复核） |

> 上表标注「无头」的项是本次用临时脚本在 Node 中模拟 DOM、React 与 `sessionStatus` 验证的；脚本不随仓库提交。提示音两条是维护者在真实会话中确认的；其余真实浏览器渲染、后台完成卡片、Windows 通知仍需要维护者按 [development.md](development.md) 的清单验收。

## 未验证 / 需要留意

- **真实配置页**：新的三组九开关在 DSH 设置页的实际排版、禁用态视觉、提示文案未打开页面检查；无头渲染只验证了 DOM 结构与属性。
- **后台完成的卡片/系统通知**：真实验证只覆盖了当前会话结束时的提示音；切到别的会话等任务完成、最小化等任务完成仍需按 development.md 第 8、10 项验收。
- **回答结束的提示音频率**：当前设计为每轮都响（含当前会话），维护者已接受；如需更安静可在「对话结束」组关闭提示音。
- **多卡堆叠与悬停展开**：只在单卡场景验证过；两张以上卡片同时存在时的视觉与交互未实测。
- **浅色/深色主题对比度**：新增的成功色对勾与分组标题未做视觉检查。
- **系统通知点击后是否真的抢到前台**：维护者确认能打开会话，抢焦点行为由系统决定。
- **窄窗口侧栏抽屉遮挡**：推断自 CSS（抽屉 z-index 70/71 > 浮层 20），未实测。
- **macOS / Linux**：系统通知通道未验证；插件只在 Windows 上使用过。
- **DSH 升级兼容**：依赖 `uiSession.sessionStatus`、`plugins.row.config`、`configForms`、`shell.overlay`，升级后需重新验证。

## 发布前清单

1. `node --check client.js`、`node --check index.js`；JSON 文件解析通过。
2. 安装后确认 Host 行 active、配置页存在、九个开关可写。
3. 确认旧覆盖行的三个值显示在「对话中断」组，总开关与「对话结束」组全开。
4. 关闭总开关的某个通道，确认对应独立开关禁用且 profile 值不变；重新打开后值恢复。
5. 用一次真实提问验证中断卡片 + 升调提示音；最小化验证系统通知只发一次。
6. 在一次真实回答结束时验证：当前会话只响降调、不弹卡；切到别的会话再让会话结束，出现「对话结束」卡片并响降调。
7. 更新本文件的「已验证」日期。
8. `git grep -n "C:\\\\Users"`、`git grep -n "AppData"` 确认没有个人路径。
9. 确认没有提交 `node_modules/`、`.acl-reports/`、`_probe.txt`、临时无头脚本。
