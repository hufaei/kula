# Spike 实测记录（2026-12-25）

> 一次性代码放在会话的 scratch 目录（`scratch/spike/`），不进本仓库。这里只记录结论和复现方法。

## 测试环境

- 官方仓库 `cognizant-ai-labs/agentic-web`，2026-12-25 的 `main` 分支（浅克隆）。
- 本地两个站点：Hub 在 `http://127.0.0.1:8080`，枫叶宿舍社区在 `http://localhost:8081`，用官方的 `serve_site.mjs` 托管。
- 两个站点都用官方 `agentify-website` 模板加 `build_network.mjs` 构建，`runtime/` 原样复制，不做修改。
- Windows，Node 24.22.1，Chrome 158。

## 实测 1：Stage 1 合规检查

用官方 `conformance/check_site.mjs http://127.0.0.1:8080/ --local-site --scripted-only` 检查 Hub。

| 版本 | `issue_proposal` 无环时的行为 | P4 结果 | 总结果 |
| --- | --- | --- | --- |
| A | 先弹确认框 | **PASS**（"A dialog opened first. The check said no, and nothing was sent."） | PASS |
| B | 不弹框，直接拒绝 | INFO（"the check saw nothing either way"） | PASS |

**结论**：两种做法都能过，但 **A 更稳**，蓝图采用 A：无环时也先弹确认框。

其他观察：
- 文件检查全部 PASS，包括 `N11`（`allow.from_downstream` 写明字段名）。本地 http 只得到 `S2` 的 WARN，正式部署用 https 即可。
- `P3`：`website_find_rings` 在没有任何社区数据时返回非拒绝结果，判为 PASS。
- `P5`：检查对同意卡片点了 Decline，Hub 没有联系社区，判为 PASS。
- `N5` 提示："§6 要求双 agent 网络，Stage 1 接受单 agent"。可以考虑给 Hub 加一个专职 agent（比如负责解读预审结果），让网络满足 §6 的写法。
- 沙箱里 Chrome 启动不了，检查需要在沙箱外运行。
- 构建时出现两条 WARNING：没有 `cruse` 块；指令里缺少模板的 `{grounding_rules}`。正式实现时照模板补上。

## 实测 2：跨站结构化数据通路

用一个脚本化的 OpenAI 兼容模拟路由（不是真实模型）加 playwright-core 驱动 Chrome：在 Hub 发一条消息，在同意卡片上点允许，观察数据流向。

链路：Hub `ring_broker` → 调用社区网络 `maple_swap_desk`（同意卡片）→ 社区 agent 调用 bridge 只读操作 `list_open_offers`（在社区的 origin 上、隐藏框架里运行）→ 写入 `sly_data.offers_maple` → 社区 front agent 的 `allow.to_upstream` 放行 → Hub 的 `allow.from_downstream` 接收 → Hub 的 `find_rings` 通过 `slyData.reads` 读到。

结果：
- `find_rings` 收到 `offers_maple`，2 条挂单，第一条 id 为 `maple-01`，与社区 `listings.json` 一致。**链路跑通。**
- trace 中依次出现 `sly_data_written` → `remote_call:ok` → `sly_data_accepted` → `tool:ok:website_find_rings`。
- 5 次模型请求里，**没有一次包含挂单内容**（检测关键词 "commuter bike" 和 "maple-01"）。结构化数据确实不经过模型。
- Hub 的 `engine.slyData` 为空：不上行就不会在聊天里出现 "Private to you" 便签。
- 一次完整的第 1 轮（1 个社区）共 5 次模型请求：Hub 2 次加社区 3 次。按此推算，4 个社区约需 14 次模型请求，在 runtime 的 24 次 agent 调用预算之内；耗时要等有真实 key 时再测。

## 尚未验证

- 部署到 Cloudflare Pages（https 加独立子域）之后，同样的链路是否正常。
- 真实模型（如 Otari `alibaba/qwen3.8-flash`）是否会按指令调用工具，以及第 1 轮 4 个社区的总耗时能否控制在 90 秒内。
- 第 2 轮的 `submit_prescreen` 数据通路（结构和第 1 轮相同，预计可行）。
