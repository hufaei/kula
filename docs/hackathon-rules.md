# 参赛说明与规则速查：Open Agentic Web Challenge

> **整理日期**：2026-12-25  
> **信息来源**：Devpost 赛事主页与官方规则页摘要；涉及资格与发奖条款的最终解释以官方页面原文为准。

---

## 1. 官方链接
- **赛事主页**：https://cognizant-agenticweb.devpost.com/
- **官方规则页（⚠️ 报名前请亲眼核对第 3 条地区排除原文）**：https://cognizant-agenticweb.devpost.com/rules
- **官方规范与模板仓库**：https://github.com/cognizant-ai-labs/agentic-web
  - MVP 规范全文：https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md
  - 社区站点目录：https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/agentic_websites.md

---

## 2. 赛事定位与主办方
- **主办与支持方**：Cognizant 主办，Cognizant AI Lab、MIT Media Lab（Project NANDA）、Mozilla（Mozilla Otari）、AWS 联合支持。
- **核心目标**：使用现有开放 Web 技术（HTML / JS / HTTPS / CORS / JSON）构建**开放智能体网络（Worldwide Agentic Web）**的开源组件与应用——AI Agent 直接在访客浏览器端运行，无需中心平台或站长自建后端，即可互相发现、建立信任并跨站协作。

---

## 3. 关键时间线
- **提交窗口**：2026-11-11 20:00 PT – **2027-01-11 08:00 PT（16:00 UTC）**
  - **北京时间（GMT+8）截稿**：**2027-01-12 00:00**
  - **内部目标交稿**：`2027-01-11 18:00`（预留 6 小时缓冲）
- **评审期**：2027-01-11 ~ 2027-01-18
- **公布获奖**：约 2027-01-19

---

## 4. 参赛资格与注意事项
- 免费参赛，面向达到居住地法定成年年龄的个人、团队或组织（非仅限学生）。
- 受常规国际贸易/地区合规条款约束；**开工前务必在 [Official Rules](https://cognizant-agenticweb.devpost.com/rules) 原文亲自复核地区排除清单与领奖条款**。
- 在 Devpost 点击 **Join Hackathon** 报名后，可通过官方指引获取 **Mozilla Otari** 开发资源/额度。

---

## 5. 奖项设置
- **一等奖**：$5,000 现金 + $1,500 Mozilla Otari 额度 + 周边与官方宣发
- **二等奖**：$3,000 现金 + $750 Mozilla Otari 额度 + 周边与官方宣发
- **三等奖**：$2,000 现金 + $500 Mozilla Otari 额度 + 周边与官方宣发
- 另有 Cognizant / 合作方员工等特别奖项（不影响主奖项）。

---

## 6. 技术要求与 Devpost 交稿清单

### 必须交付的产物
1. **公开可访问的 Open Agentic 网站（URL）**：在现代浏览器中稳定运行，符合官方仓库 MVP 规范：
   - 公开、支持 CORS 的 `.json` Agent 网络定义与清单（如 `agent-manifest.json`、`/.well-known/...` 等）；
   - 浏览器端运行时文件（`runtime/`）；
   - 供人类用户或外部 Agent 交互的界面（可含模型与 API Key 配置面板）。
2. **开源代码仓库**：项目须以开源协议公开发布（交稿前确保仓库切换为 **Public** 并包含 `LICENSE`）。
3. **项目文字说明**：清晰说明功能、架构与使用方法；**必须由参赛者本人撰写（避免 AI 生成说明文本）**。
4. **应用截图**：1 张或多张界面截图。
5. **YouTube 公开演示视频（< 2 分钟）**：
   - ⚠️ **重要硬要求**：视频中必须由**参赛者本人亲自讲解项目（不可用 AI 生成讲解/配音）**，并演示项目在浏览器中的真实运行。
6. **若使用了 Mozilla Otari（附加提交项）**：需在提交表单提供你的 Otari 账号邮箱，并用 1–2 句话反馈使用中遇到的问题及改进建议。

---

## 7. 评审流程、维度与评委

### 两阶段评审
- **Stage 1（Pass / Fail 合规初筛，一票否决）**：核验提交项目是否为符合官方 MVP 规范、能正常运行的 Open Agentic 网站。通过后才进入 Stage 2。
- **Stage 2（四项等权评分，各占 25%）**：
  1. **Technological Implementation（技术实现）**：工程构建质量，以及对 Open Agentic Web 规范与浏览器端 Agent 技术的有效运用。
  2. **Design（设计与体验完整度）**：是否交付完整、连贯的产品体验，而非粗糙的技术 PoC。
  3. **Potential Impact（潜在影响力）**：是否针对真实受众提出可信、具体的现实问题并在演示中有效解决；**顺手开发并开源给社区复用的工具/服务会纳入本项考量**。
  4. **Quality of the Idea（创意与原创性）**：是否是具创造性、**非显而易见（non-obvious）**的开放智能体网站用法，体现对多 Agent 开放网络问题空间的真正理解。

### 核心评委
- **Babak Hodjat** — Chief AI Officer, Cognizant
- **Ramesh Raskar** — Professor, MIT Media Lab / Project NANDA 发起人
- **Risto Miikkulainen** — Computer Science Professor, University of Texas at Austin
