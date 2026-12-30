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
- [ ] 备好 2–4 张界面截图，可选两处待核对条件、预审后的四人环、Maya 社区回应页、改道后的交接凭证。线上录制前核对使用的是本次构建。
- [ ] 若使用 Mozilla Otari：在 Devpost 表单填写 Otari 账号邮箱与 1–2 句真实使用反馈。

---

### 给评委的体验入口

- [免密钥演示](https://kula-hub.pages.dev/?tour=1) 也可从空白首页的 **Try a full swap** 进入。明确说明显示器换自行车的四个条件核验结果来自上次 Gemini 3.8 Flash 实测，匹配、改道和角色决定均在当前浏览器完成。现场体验真实 Agent 时请走普通首页入口。
- [实验页](https://kula-hub.pages.dev/experiments/) 分开展示历史读者覆盖、虚构目录、单人拒绝后的改道和两组语义核验（原 10 题、新增 8 题）。对比两个模型时分开看二分类和三分类，原始判断与修复后的离线复核分别展示。演示时可以切换拒绝者。528 条模拟拒绝里有 301 条仍能精确匹配，不能据此推算真实成交率。
- [实验页](https://kula-hub.pages.dev/experiments/) 可切换交换人数，另附[实验方法、数据和复现脚本](../experiments/README.md)。BookMooch 的历史清单统计人数，Kula 示例目录统计可匹配的查询数。两项实验都没有测量成交率。

## 2. <2 分钟 YouTube 演示视频结构提纲（本人出声讲解）

- **0:00–0:15｜主角的烦恼**：快毕业一周后搬走，24 寸显示器挂宿舍群两周没人要；去新城市上班需要通勤车，但有车的人不要显示器——典型的"你要的人不要你的东西"。
- **0:15–0:45｜发现人眼看不见的跨社区换物环**：
  - 录制前配置模型。在 Hub 选择 **Examples** → **24-inch monitor → Commuter bike**，点击 **Find a swap**，查看四个独立社区的授权卡。
  - 四站全部回复时有 60 条示例挂单。两条虚线对应 Sam 能否检查 Leo 的功放，以及 Maya 能否在公共场所交车。
  - 展开 **What will each board receive?** 查看将要核对的问题与条款。点 **Ask 2 boards to check**，只有社区返回有效预审结果后，相应的条件才会标记为通过。
- **0:45–1:30｜创建提案与跨站回应**
  - **Create proposal** 打开确认框，核对路线、拟议交接时间、单独安排的维修和分享范围。
  - 同浏览器演示可用 **Demo as Maya** 打开 Maple Hall 的 `confirm.html`。确认或拒绝后，点 **Record & return to Kula**，原 Hub 标签会更新。
  - 确认可以观察人数变化。若演示拒绝，在原 Hub 标签选择 **Find another route**，检查 Sam、Nadia、Devon 组成的备选路线。新提案要重新收集回应。
  - 不同设备间由成员通过原社区聊天发回链接或回复码。发起人打开链接，或粘贴后点 **Review**，核对发送者与条款后再点 **Record reply**。全员确认才显示交接凭证。
- **1:30–1:55｜社区接入**
  - 展示[社区模板](../templates/community/README.md)与显式授权名单。超过四个社区时，可选择本次查询的社区，每轮最多访问四个。
  - 标明演示使用样例数据。若使用脚本模拟模型回应，要在演示中说明。

---

## 3. Devpost 文字说明可引用的核心事实（请用自己的话写）

- **与评委 Babak Hodjat `agent-commerce-demo` 的延伸关系**：从双边纳什议价 + 可信仲裁方，延伸到多方循环易物 + 浏览器端边缘清算；保留同样原则——确定性代码算环、LLM 只做语义判断与条款起草。
- **技术事实**
  - 5 个独立静态站点，共用未修改的官方 `runtime/`。
  - 批量挂单通过 `sly_data` 送到浏览器内的匹配算法。自定义描述、聊天和工具的常规返回值会进入模型请求。预审会处理挂单 ID、目录提示或交接问题、物品标签、交接方式与公开条款。
  - 社区 `submit_prescreen` 校验挂单与条款，Hub 侧交叉校验来源和需求 ID。纯文本答复无法直接通过预审。
  - 三个预设分别演示两项条件核对、三人直接匹配和一项交接核对。
- **功能边界**
  - 社区预审与成员确认分开记录。邀请包含全组显示名、物品与条件，限参与者之间分享。
  - `termsHash` 是截取 SHA-256 的 12 个十六进制字符，用于发现条款意外变动。需在原社区渠道核对身份。
  - 发起人浏览器保留当前提案。旧提案的回应不能切换当前路线。
  - 新社区通过 PR 登记进 Hub 的 `allowed_peers`。官方站点目录是单独的登记流程。
- **灵感与类比素材**：见 [docs/notes/idea-origins.md](notes/idea-origins.md)（肾脏配对交换类比，引用项目名与国内政策前需自行查证原文）。

---

## 4. 向官方 `docs/agentic_websites.md` 提 PR 登记用信息

- **Site / Hub URL**：`https://kula-hub.pages.dev/`
- **Network URL**：`https://kula-hub.pages.dev/kula_hub`
- **一句话介绍参考**：Multi-party community swap ring finder connecting four independent static community boards over browser-side `sly_data` without a central marketplace.
