# Kula 交稿核对清单与事实提纲（仅供本人撰写文案与录制视频参考）

> **赛事硬规则**：Devpost 项目文字说明与 <2 分钟 YouTube 视频讲解均**必须由参赛者本人完成**（不可 AI 代写正文、不可 AI 配音）。本文件只列已核实的技术事实、时间节点与提纲。
> **截稿**：2027-01-12 00:00（GMT+8）；**内部目标交稿**：`2027-01-11 18:00`。

---

## 1. 提交前必须完成的人工检查

- [ ] 在 [Official Rules](https://cognizant-agenticweb.devpost.com/rules) 原文亲自复核第 3 条地区排除与领奖条款，并在 Devpost 点击 Join Hackathon。
- [ ] GitHub 仓库 `https://github.com/hufaei/kula` 设为 **Public**，确认根目录有 `LICENSE`（MIT）与 `README.md`。
- [ ] 5 个 Cloudflare Pages 站点全部在线可访问，Bot Fight Mode 确认关闭，`/.well-known/nsdeploy.json` 返回 `200` + `Access-Control-Allow-Origin: *`。
- [ ] 线上 Hub `https://kula-hub.pages.dev/` 跑 `conformance/check_site.mjs` 得到 `Result: PASS`（有 Otari key 时顺带验 `P2 page.model PASS`）。
- [ ] 4 个社区站跑 `check_partner.mjs --origin https://kula-hub.pages.dev` 全部 0 ERROR。
- [ ] Chrome / Firefox / Safari（含无痕模式）各跑通一次主线环 + `confirm.html` 回传链接。
- [ ] 向官方 `cognizant-ai-labs/agentic-web` 的 `docs/agentic_websites.md` 提交 PR 登记 `https://kula-hub.pages.dev/kula_hub`。
- [ ] 备好 2–4 张界面截图（T=0 60 条挂单与 0 环红线、修补后琥珀色主线环与结果卡、Maya 社区确认页、回传后 2/4 绿边与 4/4 交割票）。
- [ ] 若使用 Mozilla Otari：在 Devpost 表单填写 Otari 账号邮箱与 1–2 句真实使用反馈。

---

## 2. <2 分钟 YouTube 演示视频结构提纲（本人出声讲解）

- **0:00–0:15｜主角的烦恼**：快毕业一周后搬走，24 寸显示器挂宿舍群两周没人要；去新城市上班需要通勤车，但有车的人不要显示器——典型的"你要的人不要你的东西"。
- **0:15–0:45｜发现人眼看不见的跨社区换物环**：
  - 打开 `https://kula-hub.pages.dev`，点击 **Find swap rings**，依次同意连接 4 个独立 `*.pages.dev` 社区站点；
  - 60 条挂单经 `sly_data` 私密载入地图（不进入 LLM 请求），确定性找环得到 **0 rings** 和 2 条红色虚线（Sam 焊接 vs Leo 修老音响语义断边；Maya 上门自提 vs 仅公共场所交接策略断边）；
  - 点击 **Ask agents to check**，只问相关 2 个社区，社区 Agent 核对让步条款并调用 `submit_prescreen`，红线变琥珀色（明确标示"预审通过，尚未确认"），结果卡置顶弹出 4 步换物路线。
- **0:45–1:30｜确认框、独立社区页与星形回传**：
  - 点击 **Create proposal**，展示浏览器原生不可逆确认框（P4）列出路线与隐私声明；
  - 在新标签页打开 Maya 自己社区站点的 `confirm.html`（独立域名、独立暖橙配色、独立 `termsHash` 诚实提示），点 **Confirm swap** 拿到回传链接；
  - 回到 Hub 看到进度跳到 `2/4`、Maya 这段线变绿（全员确认后生成 3 词接头暗号交割票）。
- **1:30–2:00｜社区模板与可推广性**：
  - 展示 `templates/community/`：任何社区发布一份 `listings.json`、部署静态站、向 Hub 提 PR 登记即可加入网络；
  - 顺带一句点出：挂单与找环引擎领域无关，同一协议也适用于时间银行、宿舍对调、排班互换等不用货币的场景。

---

## 3. Devpost 文字说明可引用的核心事实（请用自己的话写）

- **与评委 Babak Hodjat `agent-commerce-demo` 的延伸关系**：从双边纳什议价 + 可信仲裁方，延伸到多方循环易物 + 浏览器端边缘清算；保留同样原则——确定性代码算环、LLM 只做语义判断与条款起草。
- **真实技术亮点（均已验证）**：
  - 5 个独立 HTTPS origin（`kula-hub` + 4 个社区站），零后端，原样使用官方 `runtime/`；
  - 跨站 `sly_data` 传递 60 条挂单与预审记录，挂单原文不进入任何模型请求；
  - 社区 `submit_prescreen` 在代码侧校验 `offer_id`/`clause_id`，Hub 侧交叉校验 `want_id`，模型纯文本永远不会让界面变色；
  - 提供可复用社区模板 `templates/community/`（4 步接入指南）。
- **诚实边界（加分项）**：
  - 社区 Agent 预审通过 ≠ 成员本人同意（视觉用琥珀色与绿色严格区分）；
  - `termsHash`（12 位 SHA-256）只防条款被意外改动，不证明身份，身份信任仍依托社区现有渠道与当面 3 词接头暗号；
  - 新社区通过 PR 登记进 `allowed_peers`（与官方 `agentic_websites.md` 目录一致）。
- **灵感与类比素材**：见 [docs/notes/idea-origins.md](notes/idea-origins.md)（肾脏配对交换类比，引用项目名与国内政策前需自行查证原文）。

---

## 4. 向官方 `docs/agentic_websites.md` 提 PR 登记用信息

- **Site / Hub URL**：`https://kula-hub.pages.dev/`
- **Network URL**：`https://kula-hub.pages.dev/kula_hub`
- **一句话介绍参考**：Multi-party community swap ring finder connecting four independent static community boards over browser-side `sly_data` without a central marketplace.
