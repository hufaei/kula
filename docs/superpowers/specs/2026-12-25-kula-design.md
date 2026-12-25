# 最终锁版产品与架构蓝图（v3 · Final）：Kula

> **命名出处**：典出人类学史上最著名的零货币多方循环交换网络 **Kula Ring（库拉圈）**——在 Open Agentic Web 上重建去中心化、无抽成的多方换物闭环。  
> **目标赛事**：Open Agentic Web Challenge（`cognizant-agenticweb.devpost.com`）  
> **截止时间**：2027-01-12 00:00（GMT+8）；内部目标交稿：`2027-01-11 18:00`  
> **评审状态**：已通过两轮共 10 位独立盲审 Agent 压力测试并完成全部收口（v3 锁版；获批后进入实施计划，获批前不建仓、不写代码）

---

## 1. 一句话主旨与核心定位

- **比赛主旨**：让普通静态网站发布标准清单（`agent-manifest.json` + `.network.json`），无需中心服务器、不烧站长 Token，访客自己的浏览器即可驱动不同网站的 AI Agent 跨站协作。
- **产品主旨**：一个**零平台、零抽成的邻里/校园多方循环换物网络**——每个参与者只托管一张自己的静态摊位页；访客浏览器作为**零服务器边缘清算器（Edge Clearinghouse）**，拉取周边摊位声明式策略，先把传统匹配下的 **`0 Valid Rings Found`** 暴露出来，再针对瓶颈断边做 1–2 轮跨站语义谈判与隐私底线策略转译，让原本无解的多方换物长出 **你 → Sam → Leo → Maya → 你** 闭环。

---

## 2. 拓扑结构与零成本部署（5 个统一根路径免费 Origin）

全部代码开源在单个 GitHub 仓库（MIT License），通过 5 条构建脚本部署到同一免费静态平台（优先 **Cloudflare Pages**，次选 Vercel Hobby）的 **5 个根路径独立子域**，零域名费用、零子路径分裂。

- **Stage 1 合规硬配置（全部 5 站自动产出并通过 `build_network.mjs` + `check_site.mjs`）**：
  - 自动生成 `_headers` / `vercel.json` / `.nojekyll`：对 `*.json`、`/.well-known/*`、`runtime/*`、`bridge/*` 显式下发 `Access-Control-Allow-Origin: *` 与正确 `Content-Type: application/json`；对 `/bridge/*` **显式移除 `X-Frame-Options` 并下发 `Content-Security-Policy: frame-ancestors *`**；
  - 所有跨源发现统一使用 `new URL('agent-manifest.json', baseUrl)`；
  - `links.json` 严格遵循官方 `{ "version": 1, "networks": { "<net>": { "<slot>": "<url>" } } }` Schema；
  - 原版未改动的 `skills/agentify-website/runtime/` 在全部 5 个站点**首屏直接挂载**（禁止懒加载隐藏，防 Headless `check_site.mjs` 挂科），Hub 主舞台直接复用同一套 manifest / `links.json` / `bridge/` 加载原语，消除“双引擎合规套壳”风险。

| 站点 | 独立 Origin（免费根路径） | 角色、位置与默认 Offer / Want |
| --- | --- | --- |
| **Hub (Stall #0 · You)** | `kula-hub.pages.dev` | 主撮合舞台 + 隐私金库 + `runtime/` 抽屉；Local：`24" IPS Monitor` → 换 `City Commuter Bike`；Remote：`1h Frontend/Resume Review` → 换 `Indie Poster or $50 Book e-Gift Card` |
| **Stall 1 · Maya** | `kula-maya.pages.dev` | 毕业搬家学生（`Local only` · 1.2km）：有 `7-Speed Commuter Bike`（默认要求上门自提 → **触发本地隐私底线拦截 & Turn-2 脱敏还价**）；想要 `35mm Film Camera` |
| **Stall 2 · Leo** | `kula-leo.pages.dev` | 街坊咖啡胶片迷（`Local + Remote` · 1.8km）：有 `Olympus OM-1 35mm Film Camera`（Remote 可邮寄 `2x 35mm Film Pack`）；想要 `Vintage Audio Fix`（策略允许自备电容耗材；Remote 要 `1h Remote Circuit Debug`） |
| **Stall 3 · Sam** | `kula-sam.pages.dev` | 宿舍硬件理工男（`Local + Remote` · 0.9km）：有 `Bike Repair & Electronics Soldering (2h)`（**与 Leo 构成语义断边 → 谈判达成“免费焊 2 小时但 Leo 自备替换电容”条件让步**；Remote 可做 `1h Remote Circuit Debug`）；想要 `24" External Monitor`（Remote 要 `1h Frontend/Resume Review`） |
| **Stall 4 · Kai** | `kula-kai.pages.dev` | 远程独立设计师（`Remote only` · 18km）：Local 模式下本地预筛零请求灰显；Remote 模式下入环——有 `Custom Indie Poster / $50 Book e-Gift Card`，想要 `Analog Film Mail-in Pack (2 rolls)` |

> **防僵尸库存元数据**：所有 `stall.json` 强制包含 `expiresAt` 与 `meetupWindow` 字段，客户端自动过滤过期摊位。

---

## 3. 核心算法、隐私双铁律与诚实的静态交割协议

### 3.1 通用神经符号管线：闭环剪枝引导的语义修补（Graph-Deficit-Guided Repair）
1. **拉取与预筛**：沿标准 `links.json` 拉取候选摊位清单、`.network.json` 与 `stall.json`；本地按 Haversine 模糊距离（Local）或履约模式（Remote）预筛，超距/过期节点零请求灰显。
2. **T=0 传统匹配（暴露 `0 Valid Rings`）**：纯确定性精确匹配先运行，直接渲染 **`0 Valid Rings Found`**。
3. **候选软边生成 + 闭环剪枝（Cycle-Completion Leverage）**：
   - 通过轻量粗粒度类目/标签重叠生成潜在软边（Tentative Edges），以及策略冲突边（如 `Maya → You` 上门自提被拒）；
   - **拓扑剪枝**：仅筛选“一旦修补即可闭合包含 `You` 且长度 ≤ 4 的环”的 Top-$K$ 瓶颈边，避免 $O(N^2)$ 无效 LLM 调用；
4. **定向 1–2 轮多属性协商**：
   - `Sam ↔ Leo`：从字面错配谈出真实条件让步（*免费焊 2 小时，Leo 自备替换电容包*）并写入提案条款；
   - `Maya → You`：基于结构化底线枚举 `no_doorstep_pickup` 自动发起 Turn-2 脱敏还价（*周六 14:00 Maple Library Plaza 公共交接*），Maya 同意妥协。
5. **终局确定性找环（Vitest 覆盖）**：边权更新后重跑简单环求解器，优先输出包含 `You` 的最短/条件最干净闭环（Local：`You → Sam → Leo → Maya → You`；Remote：`You → Sam → Leo → Kai → You`）。

### 3.2 独立开源生态组件：`packages/wwaw-privacy-gate`
完全与换物业务解耦，带独立 `README`、威胁模型声明、Vitest 属性测试以及 **1 个 15 行非换物场景复用示例**（如跨站日程/求职脱敏）：
- **铁律 1 · 零入模非干扰（Non-Interference）**：`Privacy Vault` 原文（精确门牌号、坐标、邮箱、手机号、原始私密备注）**绝对不进入任何发往第三方 LLM API 的 Prompt 上下文**（只喂抽象结构化枚举如 `no_doorstep_pickup`、`radius_2.5km`），从根源免疫恶意 `.network.json` 的 Prompt Injection 诱导泄密；
- **铁律 2 · 出站确定性 DLP 拦截网关**：对所有出站 `fetch`、`postMessage`、`#proposal=` 载荷做确定性扫描，命中任何 Vault 字段直接硬阻断并记录脱敏对比；
- **清晰的双信任边界**：① 保护 Vault 不泄露给第三方 LLM 供应商；② 保护交割凭证与跨站调用不向对端站点泄露任何 PII。

### 3.3 诚实的静态 Web 交割协议（拒绝假锁单、免疫无痕存储隔离）
- **`bridge/` 100% 无状态只读**：跨源 `bridge/` 仅负责核验目标摊位公开物品状态与返回确定性提案摘要，**严禁读写任何 `localStorage`/Cookie**，附 4 秒超时降级，确保 Chrome/Firefox/Safari 无痕模式 100% 稳定；
- **乐观软提案 + 链式接力签收（Pass-the-Link）**：
  - **Local 模式**：锚定社区固定同场交割窗口（周六 14:00 图书馆广场一手交一手，化解 4 方鸽子风险）。Hub 签出 `1/4 (You)` 交割票（仅含公开物品 ID、碰头点、时间、3 词暗号，**严禁 PII 入 URL**）；点击按钮**新标签页**打开 `kula-maya.pages.dev/#proposal=...`（显眼域名角标与独立主色），在 Maya 站点击确认后状态推进为 `2/4 (You + Maya)` 并生成**可复制的下一跳 `#proposal=` 接力链接**，绝不伪造自动同步的 `4/4`；
  - **Remote 模式**：Stage-2 勾选联系方式后，仅在 Hub 本地内存生成**面向单一直接对接方的可复制私信 / `mailto:` 交接草案**，绝不假装静态站有后台收件箱。

---

## 4. 界面布局与双模式交互（13 寸笔记本零拥挤）

- **顶栏**：标题 + `Local / Remote` 切换 + 右上角 **`Protocol & BYOK ↗`** 侧滑抽屉（严格分 3 个 Tab：`BYOK` / `Peers` / `Official Runtime`，并带 `Open Runtime in New Tab ↗` 逃生口）。
- **左栏（~300px，零纵向溢出）**：
  - 「我的小摊」精简卡（支持快速改单组 Offer/Want）；
  - **零依赖 SVG 模糊半径雷达**（≤130px 高，街区预设 + 1–5km 半径滑块，零瓦片闪烁与防火墙风险；切到 Remote 时平滑折叠为紧凑 `Remote · Async Shipping` 状态条）；
  - 单行折叠式 `🔒 Privacy Vault` 胶囊；
  - **吸底固定（sticky footer）唯一主按钮：`Find Swap Ring`**，确保 `1280×700` 首屏永不掉出折线外。
- **右栏（~70% 主舞台）**：
  - **T=0 初始态**：加载完跨源清单后立刻展示 **`0 Valid Rings Found`** 候选图（Kai 灰显，标出 2 条红/琥珀断边），评委未点按钮即 3 秒看懂痛点；
  - **两拍清晰交互**：
    - *第 1 拍（真实暂停授权）*：点击 `Find Swap Ring` 后，底部滑出不遮挡环图的**黑条涂抹隐私信封栏**，直观展示被涂黑的门牌/邮箱与外发最小字段（点 `Inspect Raw` 才展开 JSON），用户点击 **`Approve & Negotiate`**；
    - *第 2 拍（6–8 秒单点聚光灯）*：底部栏收起释放空间，舞台右上角标清状态胶囊（`Simulated Dialogue · Real Cross-Origin & DLP` / `Live LLM`），逐条大字号聚焦修补 `Sam ↔ Leo`（~3s）与 `Maya → You`（~3s）→ 4 方闭环亮起 → 展开 Stage-2 Handoff Pass → 新标签页跳 Maya 独立子域验票。
- **Live BYOK 单路精简架构**：
  - 仅实现**一套 OpenAI-Compatible 客户端**（可配 `baseUrl` + `model` + `apiKey`，一条代码同时覆盖 OpenAI、**Mozilla Otari** 与 Gemini 官方 OpenAI 兼容端点 `.../v1beta/openai/`），强制 JSON Mode + Schema 校验 + 1 次重试 + 明确 CORS/网络错误提示；
  - 内置 **2 个一键「同义改写实测」胶囊**（如将 `24" IPS Monitor` 改为 `24-inch USB-C Display`），让评委 1 秒验证真实 LLM 即兴语义谈判而不破坏 4 方环拓扑。

---

## 5. P0 死保 vs. P1 降级边界

- **🟢 P0 死保（~42–48h 净编码，17 天从容做精）**：
  - 5 个根路径免费独立 Origin + 全量通过 `build_network.mjs` / `check_site.mjs` + 原版 `runtime/` 首屏挂载；
  - `packages/wwaw-privacy-gate` 独立开源包（双铁律 + Vitest + 非换物示例）；
  - 闭环剪枝 + 确定性找环 + SVG 模糊半径雷达 + 两栏主舞台（T=0 展示 0 环 + 两拍授权与聚光灯）；
  - 无状态只读 `bridge/` + 新标签页 Maya 链式接力签收 `#proposal=`；
  - 单路 OpenAI-Compatible Live BYOK + 2 个同义改写实测按钮；
  - 仓库内置干净的 `templates/my-stall/` + 自动跑 `build_network.mjs` 的 GitHub Actions 部署模板；
  - <2 分钟高能英文 YouTube 视频 + 英文 Devpost 文档 + 上游 `docs/agentic_websites.md` PR。
- **🟡 P1（仅在 Day 9 检查点提前达标后于 Day 11–12 选做）**：
  - 网页版 60 秒图形化开摊配置预览器（导出 3 个配置文件）；
  - `Peers` Tab 中动态粘贴外部 Kula 摊位 URL。
- **🔴 彻底砍掉**：Leaflet + CARTO 瓦片、真实浏览器 Geolocation、浏览器端编译全量 ZIP、双套 LLM 协议、非标外站只读降级、0 号多商品 CRUD。

---

## 6. 17 天铁血节奏与 Day 9 硬熔断（2026-12-25 ~ 2027-01-11 18:00）

- **Day 1–3（Safari 无痕门禁）**：建仓、锁定官方 `runtime/` 与 `build_network.mjs`、5 站根路径骨架上线并**在 Chrome/Safari 无痕模式下提前实测通过 5 源 CORS + `bridge/` + 原版 `/runtime/` + `check_site.mjs`**；完成 `packages/wwaw-privacy-gate` 与找环/剪枝引擎 + Vitest。
- **Day 4–9（主体验检查点 + 硬熔断线）**：完成两栏主舞台、SVG 模糊雷达、T=0 与两拍聚光灯、`#proposal=` 跨站验票签收与 Local/Remote 闭环。**【Day 9 熔断线】**：若 Day 9 晚 Local 主链路未全线部署跑通，立刻砍掉 Remote（Kai）与全部 P1，全力保主线。
- **Day 10–12（硬性 Feature Freeze）**：接通单路 OpenAI-Compatible Live BYOK + 同义改写胶囊 + `templates/my-stall/` CI + 上游 PR（若提前则补 P1 配置器）。**Day 13 起严禁加新功能**。
- **Day 13–17（留足 5 天验收与视频）**：三浏览器无痕全测（含真 Key 实测）→ 精磨 <2 分钟英文 YouTube 视频（前 45 秒直击 Local 闭环与跨站验票）→ 撰写英文 Devpost 文档与截图 → `2027-01-11 18:00` 前提交。

---

## 7. R3 终审锁死的 5 条编码级执行护栏（Day 1 开工生效）

1. **多边缺口剪枝（修补 $d \le 2$）**：候选图在 $E_{\text{exact}} \cup E_{\text{tentative}} \cup E_{\text{conflict}}$ 上搜索经过 `You`、长度 $\le 4$ 且总缺口 $d \le 2$ 的最小缺口简单环（覆盖主 Demo 的 2 条断边），并补 30–50 节点合成图 Vitest 压测，证明 LLM 调用从 $O(N^2)$ 降至 $O(K)$。
2. **Day 1–2 先跑通真机合规与部署地基再写业务 UI**：
   - 先核对官方 `conformance/check_site.mjs` 对原版 `runtime/` DOM 可见性与模块导出的断言，绝不把 `runtime/` 藏进 `display:none` 抽屉；
   - Cloudflare Pages `_headers` 所有路径必须以 `/` 开头（`/*.json`、`/*`、`/.well-known/*`、`/bridge/*`），`/bridge/*` 显式移除 `X-Frame-Options` 并下发 `Content-Security-Policy: frame-ancestors *`；
   - 使用 **单条 GitHub Actions + `wrangler pages deploy` 推 5 站**，规避 Cloudflare Pages 免费版 500 次构建/月上限；
   - Day 2 即用纯净原生 `fetch`（禁用会注入 `x-stainless-*` 头的 `openai` SDK）在生产域探活 OpenAI / Otari / Gemini `/v1beta/openai/` 的浏览器 CORS 与 JSON 解析。
3. **Local 绝对优先，Remote 移至 Day 9 过关后补，外部第 6 摊位 URL 提回 P0**：前 8 天只打磨 Local 主链路到极致；在 `Peers` Tab 保留 P0 级别的「粘贴外部 Kula 摊位 URL」（复用同一套 `new URL('agent-manifest.json', baseUrl)` 加载器），证明网络开放可扩展。
4. **评审日防翻车硬细节**：核心 4 摊 `expiresAt` 设为 `2027-12-31`（防 1 月底/2 月评审打开变空屏）；`#proposal=` 携带短 SHA-256 `termsHash` 防静默篡改并在 Maya 签收页加一键 `Open Next Hop: Leo ↗`；Simulated 模式仅允许切换预设/同义改写胶囊，自由文本输入需明确提示切 Live BYOK；第 2 拍聚光灯支持暂停/重播并在闭环后保留折叠凭证回看区。
5. **隐私与学术表述严谨度**：`Privacy Vault` 仅驻留 JS 闭包内存（绝不落 `localStorage`/DOM）；DLP 扫描做大小写/URL/JSON 规范化解码，且预设住址（`412 Elm St Apt 3B`）与公共点（`Maple Library Plaza`）零词重叠防误杀；对外诚实表述为 **Edge-Mediated Proposal Synthesis over Public Concession Envelopes（基于公开让步边界的边缘调解式提案合成）**，LLM 在 `Maya → You` 上的职责限定为对齐非结构化自然语言交付备注并起草具体交接条款。

