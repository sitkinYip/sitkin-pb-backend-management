# 管理后台 NFC 邀请本地验收 · 2026-12-03

在管理仓库工作区 `7ee34f6e9a125eb93fab4e017e3ca0227bc35e3b` 上验收。相对执行计划的审阅基线 `7d44d967`，创建玩家、重置密码及派发摘要接口仍可复用。生产构建输出到 `dist/`，本轮未提交、推送或部署。浏览器只访问回环地址，派发、玩家和管理员身份均使用虚拟数据。

## 执行结果

环境为 Node.js 24.13.0、pnpm 10.28.2 和 Chromium 158.0.8127.91。本地命令日志、逐视口结果及截图位于 `artifacts/validation/nfc-entry-20261203/`。

| 命令 | 结果 | 本地记录 |
| --- | --- | --- |
| `pnpm test:admin` | 130 项通过，0 失败、0 跳过；其中 NFC 82 项 | `admin-tests.log` |
| `pnpm exec tsc --noEmit` | 通过，无类型错误 | `types.log` |
| `pnpm check:contracts --admin-only` | 管理端 1 份生成契约与源文件一致 | `contracts.log` |
| `pnpm build` | 生产构建成功；Vite 提示主包超过默认 500 kB 阈值 | `build.log` |
| `git diff --check` | 通过 | `diff-check.log` |
| `python3 tests/nfc-entry-browser.py` | 5 种视口 × 深浅两套主题，10 组通过 | `browser.json`、PNG 截图 |

## 用例覆盖

| 执行计划 | 本次结果 |
| --- | --- |
| P01～P06 | 69 条共享向量逐条运行，其中有效 10 条、拒绝 59 条。另测账号规范化、参数换序、受控 origin、一次解码、孤立代理项、全部禁用控制字符及 2048/2049 长度边界。共享 JSON 的 SHA-256 为 `93a71116c030ec240918bb032e78f7cdbfd94676d10cb80cb4344f547f33098b` |
| P07 | 独立解码器读回 Ant Design 渲染的二维码。Chromium 的 10 张二维码截图全部还原为与显示及复制逐字符一致的 429 字节虚拟 URI |
| P08 | 读取目录和派发摘要后，从选择、输入、生成到主动复制及再次预览，观察到 0 次网络请求。单测另覆盖复制被拒、编辑后旧预览失效、存储与地址栏未写入 |
| P09 | 关闭重开、直接切玩家、管理员退出、组件卸载重建后，密码为空且重新掩码，选择、链接和二维码已销毁。另验旧读取迟到、前一管理员的 401、另一浏览器标签页执行真实退出操作 |
| A01～A14（含 A07b） | 鸿蒙客户端流程未在本轮运行 |
| L01～L07 | 本轮只验收本地二维码读回。实体 NFC、市场安装、延迟链接及线上落地页均未在本轮测试 |

浏览器覆盖 1440×900、1024×768、768×1024、390×844、320×568，使用减少动画设置、键盘操作、32 位账号、100 位任务 ID，以及 0、1、15 条本人记录。验证了加载、空态、失败重试、撤回/下线禁用、校验首错焦点及关闭后的焦点恢复。1024×768 另在两种主题下检查了 200% 页面缩放。剪贴板写入由隔离浏览器上下文接收。

## 边界与交付

- 单行密码输入框会吞掉粘贴内容中的换行。抽屉会拒绝此类粘贴、提示原因并清除旧结果。合法首尾空格和有效代理对可原样往返。
- 固定像素抽屉在 1024 像素宽、200% 缩放时曾向左溢出 96 像素，现按可用宽度夹紧。最窄视口和缩放场景均已复测。
- 本期采用手动输入已成功设置的临时密码。已有重置表单的密码字段卸载后即移除。管理员主动复制后的系统剪贴板、实体标签空间及写卡结果各有独立生命周期。
- 实现与配置文件为 `src/game/nfc-entry.ts`、`src/game/NfcEntryDrawer.tsx`、`src/game/OperationPages.tsx`、`src/styles/admin.css`、`.env.example`。
- 协议及资料为 `docs/nfc-entry-protocol.md`、`backend/contracts/nfc-entry-v1.fixtures.json`、`README.MD` 和本验收记录。两个正式入口的落地页和域名关联由 `starward_operations` 维护。
- 测试文件为 `tests/nfc-entry.test.mjs`、`tests/nfc-entry-drawer.test.mjs`、`tests/nfc-entry-browser.py`。`package.json` 与 `pnpm-lock.yaml` 增加了仅用于测试的 Happy DOM 和 jsQR。

## 复跑浏览器检查

本机需有 Google Chrome 及 Python Playwright。在管理仓库开启回环开发服务器，使用备用正式 origin 检查环境变量覆盖。

```sh
VITE_POCKET_BASE_HOST=http://127.0.0.1:4187 VITE_NFC_INVITE_ORIGIN=https://starward.sitkin.cn pnpm exec vite --host 127.0.0.1 --port 4187 --strictPort
```

随后在同一仓库的另一终端运行以下命令。脚本拦截业务请求并提供虚拟响应，阻止所有外域请求。

```sh
python3 tests/nfc-entry-browser.py
```
