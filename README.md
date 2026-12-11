<div align="center">

# PhishGuard

**AI 原生、物理隔离的现代化开源安全意识与钓鱼演习平台**

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](./LICENSE)
[![React 18 + Ant Design 5](https://img.shields.io/badge/Frontend-React%2018%20%2B%20Ant%20Design%205-1677ff.svg)](./frontend)
[![FastAPI + Celery](https://img.shields.io/badge/Backend-FastAPI%20%2B%20Celery-009688.svg)](./backend)
[![PostgreSQL + Redis](https://img.shields.io/badge/Storage-PostgreSQL%2015%20%2B%20Redis%207-336791.svg)](./docker-compose.yml)
[![Docker Compose](https://img.shields.io/badge/Deploy-Docker%20Compose-2496ed.svg)](./docker-compose.yml)

**简体中文** | [English](./README_EN.md)

<br />

<img src="./docs/screenshots/dashboard-zh.png" alt="PhishGuard 总览控制台" width="100%" />

</div>

---

> [!IMPORTANT]
> **仅限授权使用**：PhishGuard 专为企业内部安全意识培训、钓鱼模拟演习与红蓝对抗设计，严禁用于针对任何未经明确书面授权的外部目标或个人。使用前请仔细阅读 [SECURITY.md](./SECURITY.md)。

---

## 目录

- [为什么选择 PhishGuard？](#为什么选择-phishguard)
- [系统架构](#系统架构)
- [核心功能亮点](#核心功能亮点)
- [界面预览](#界面预览)
- [快速开始](#快速开始)
- [完整使用指南](#完整使用指南)
- [进阶配置](#进阶配置)
- [环境变量参考](#环境变量参考)
- [本地开发与贡献](#本地开发与贡献)

---

## 为什么选择 PhishGuard？

传统钓鱼演习平台往往需要手工编写 HTML、在现代 SPA/SSO 登录页上容易失效、管理后台与追踪入口混部署，且缺乏组织架构级汇报能力。**PhishGuard** 从底层架构到交互体验重新设计了完整的企业安全演习闭环：

| 能力维度 | 传统开源工具 | PhishGuard |
| :--- | :--- | :--- |
| **演习内容制作** | 手工编写邮件与落地页 HTML | **AI 一键演习向导**：一句话并行生成配套邮件 + 落地页，支持 AI 自检修正与多轮对话微调 |
| **日常运维交互** | 多级菜单反复点击查询 | **内置流式 AI 助手**：SSE 流式对话 + **14 项平台工具**，自然语言查统计、启停活动、触发采集 |
| **常态化周期演习** | 每月人工复制、重新构思 | **全自动常态演习**：Cron 定时触发，AI 自动构思不重复场景并自动发起投递 |
| **现代登录页（SPA / SSO）** | 静态克隆经常丢失动态 Token | **实时流式透明反向代理**：动态重写 HTML/JS/Cookie/跳转，适配 OWA、M365 与现代 SSO 门户 |
| **安全隔离架构** | 单体进程混合暴露 | **双 FastAPI 物理隔离**：管理面与追踪面完全解耦，受害者流量永不触达管理后台 |
| **公网 HTTPS 暴露** | 手动买 VPS 配 Nginx + 证书 | **内置 SSH 反向隧道 + Caddy 自动 HTTPS**：Web 界面一键初始化密钥与启停公网入口 |
| **目标采集与治理** | 仅支持手工导入 CSV | **内置 `theHarvester` OSINT**（30+ 情报源）+ 跨域同前缀去重 + 异常邮箱清洗 + 白名单 |
| **管理层汇报** | 仅导出原始 CSV 明细 | **四级组织架构树（`T1→T4`）** 部门归因、风险分布条与一键 `.xlsx` 报告导出 |
| **界面与国际化** | 老旧模板 / 单一语言 | **Ant Design 5 Pro 控制台**：顶栏一键切换 **简体中文 / English**，全面适配移动端 |

---

## 系统架构

### 微服务物理隔离架构

PhishGuard 采用**管理控制面**与**受害者追踪面**物理隔离的双 FastAPI 架构，两者不共享路由、不共享数据库 Session，仅通过 PostgreSQL 数据行间接通信：

```mermaid
flowchart TB
    subgraph Client["访问入口"]
        Admin(["安全运营人员 / 浏览器"])
        Target(["演习目标 / 收件人"])
    end

    subgraph ControlPlane["管理控制面（内网隔离）"]
        Nginx["Nginx 网关 (:80)<br/>/api/* → backend · / → frontend"]
        Frontend["Frontend SPA<br/>React 18 + Ant Design 5<br/>中英文双语控制台"]
        Backend["Backend API (FastAPI)<br/>JWT / CAS SSO · Fernet 加密<br/>AI 引擎 · 活动编排 · 报告生成"]
    end

    subgraph AsyncPlane["异步调度与情报采集层"]
        Worker["Celery Worker<br/>错峰发信 · 指数退避重试 · 部门同步"]
        Beat["Celery Beat (DatabaseScheduler)<br/>常态化演习 · 定时采集 · 探活告警"]
        Harvester["theHarvester REST (:5000)<br/>30+ OSINT 公开情报源"]
        SMTP["Postfix / 外部 SMTP<br/>TLS / SSL 投递"]
    end

    subgraph PublicPlane["公网追踪面（独立暴露）"]
        PhishServer["phish-server (FastAPI :8080)<br/>追踪像素 /t · 静态落地页<br/>透明反向代理 · 举报 /report · 单 IP 限速"]
        Tunnel["可选：SSH 反向隧道 + Caddy<br/>自动签发 HTTPS 公网入口"]
    end

    subgraph Storage["数据与消息存储"]
        PG[("PostgreSQL 15<br/>核心业务与事件存储")]
        Redis[("Redis 7<br/>Celery Broker & 缓存")]
    end

    subgraph External["外部集成（可选）"]
        LLM["OpenAI 兼容大模型<br/>OpenAI / DeepSeek / Qwen / vLLM"]
        Webhook["Webhook 告警与 SIEM<br/>HMAC-SHA256 验签"]
    end

    Admin --> Nginx
    Nginx --> Frontend
    Nginx --> Backend

    Backend --> PG
    Backend --> Redis
    Backend --> Harvester
    Backend -.-> LLM

    Redis --> Worker
    Redis --> Beat
    Worker --> PG
    Worker --> SMTP
    Beat --> PG
    Worker -.-> Webhook

    Target -.-> Tunnel
    Tunnel -.-> PhishServer
    Target --> PhishServer
    PhishServer --> PG
    PhishServer -.-> Webhook

    style ControlPlane fill:#f0f7ff,stroke:#1677ff,stroke-width:1.5px,color:#141414
    style PublicPlane fill:#fff7e6,stroke:#fa8c16,stroke-width:1.5px,color:#141414
    style AsyncPlane fill:#f6ffed,stroke:#52c41a,stroke-width:1.5px,color:#141414
    style Storage fill:#fafafa,stroke:#8c8c8c,stroke-width:1.5px,color:#141414
```

### 演习全链路闭环流程

```mermaid
sequenceDiagram
    autonumber
    actor Admin as 安全运营人员
    participant UI as PhishGuard 控制台
    participant LLM as AI 大模型
    participant Celery as Celery 调度/发信
    participant Target as 目标收件人
    participant Phish as phish-server (独立追踪面)

    Admin->>UI: 输入一句话场景（一键演习）或配置 Cron（常态演习）
    UI->>LLM: 并行生成邮件模板 + 落地页（含自检修正）
    LLM-->>UI: 返回可编辑模板与实时沙箱预览
    Admin->>UI: 确认排期窗口与目标群组并启动
    UI->>Celery: 按时间窗口/工作日为每人随机打散 ETA
    Celery->>Target: 投递含专属 rid 链接与追踪像素的邮件
    Target->>Phish: 打开邮件 (/t) → 点击链接 → 提交表单 / 举报 (/report)
    Phish-->>UI: 实时落库并触发 HMAC-SHA256 Webhook 推送
    Admin->>UI: 查看转化漏斗、四级部门归因并导出 Excel 报告
```

---

## 核心功能亮点

### 1. 全链路 AI 引擎（兼容 OpenAI / DeepSeek / Qwen / vLLM）
在 **系统设置 → AI 与 Webhook** 配置任意 OpenAI 兼容接口（热生效，无需重启容器），即可开启三大 AI 能力：
- **三步一键演习向导**：输入一句话场景描述 → AI 并行产出邮件模板与落地页 → 在线双栏源码编辑、沙箱实时预览、查看 AI 自检修正说明并支持多轮对话微调 → 配置排期直接发起。
- **全自动常态化演习**：设定 Cron 周期与目标群组后，系统自动调度 AI 构思全新不重复的演习主题并周期性发起，完整留存每次执行日志与 Prompt。
- **交互式 AI 助手**：内置右下角悬浮球与全屏 `/chat` 界面，支持 SSE 流式回复并集成 **14 项平台工具**（总览查询、活动启停、立即发送、资产检索、发起邮箱采集等）。

### 2. 双模式落地页：静态 HTML + 实时透明反向代理
- **静态 HTML 模式**：支持 AI 生成、URL 抓取或手工编写，自动注入隐藏 `_rid` 追踪字段，提交表单后自动 303 跳转至安全意识培训页。
- **透明反向代理模式**：实时流式代理真实目标网站，动态重写 HTML/CSS/JS 中的链接、表单动作、Cookie 域与 `Location` 重定向，完美适配 OWA、M365、现代 SPA 与企业 SSO 登录页。
- **无污染沙箱预览**：`/preview/{id}` 同时支持静态与代理模式预览，顶部注入预览横幅且绝不污染统计数据。

### 3. 零信任物理隔离与运维安全加固
- **彻底物理隔离**：`backend` 与 `phish-server` 独立进程、独立端口，即便公网追踪端口遭遇压测或扫描，也无法访问管理 API。
- **精细化防滥用与探活**：Web 界面热配置单 IP 端点限速（`/t`、落地页、表单提交）、Docker 容器 CPU/内存配额限制，以及后台定时健康监控与 Webhook 异常告警。
- **凭据落盘加密**：SMTP 密码、SSH 私钥等均通过 `cryptography.Fernet` 加密存储。

### 4. 拟人化错峰投递与开箱即用 SMTP
- **智能发送窗口**：根据起止时间、每日工作时段（如 `09:00–18:00`）与工作日自动随机打散每位收件人的投递时间；活动进行中仍支持对未发邮件动态重新排期。
- **弹性投递控制**：失败自动指数退避重试（`60s × 2ⁿ`，最多 3 次），支持 **立即发送** 覆盖排期、**暂停 / 恢复 / 标记完成**。
- **内置 Postfix**：开箱即可发信，同时也支持对接外部带认证 / STARTTLS / SSL 的企业 SMTP 中继并提供在线连通性测试。

### 5. 目标情报采集、治理与四级部门报告
- **内置 OSINT 邮箱采集**：集成 [theHarvester](https://github.com/laramies/theHarvester)（30+ 情报源），支持一次性与定时域名采集、可视化 API 密钥维护与一键入库目标群组。
- **智能去重与白名单**：支持精确邮箱去重与**跨域同前缀去重**（如 `alice@corp.com` 与 `alice@sub.corp.com`）、一键清洗异常邮箱以及单目标加白跳过。
- **四级组织架构归因报告**：支持 CSV 或可插拔企业目录同步 API（`DEPT_SYNC_API_URL`）维护 `T1–T4` 组织树，生成交互式部门汇总表、风险等级分布条并一键导出 `.xlsx` Excel 报告。

### 6. 一键公网隧道、Webhook 与企业认证
- **SSH 反向隧道 + Caddy 自动 HTTPS**：在设置页输入一次性 SSH 密码即可自动生成上传密钥，一键启停公网反向隧道，Caddy 自动签发 HTTPS 并同步更新 `PHISH_BASE_URL`。
- **实时 Webhook 事件推送**：实时推送开信、点击、提交、举报与健康告警事件，请求头附带 `X-PhishGuard-Event` 与 HMAC-SHA256 签名 `X-PhishGuard-Signature`。
- **灵活鉴权体系**：支持本地 JWT 登录、个人自动化 API Token（`X-API-Token`）以及标准 **CAS 2.0/3.0 单点登录 + 访问白名单**。

---

## 界面预览

<table>
  <tr>
    <td width="50%">
      <strong>英文模式总览（一键切换 EN / 中文）</strong><br />
      <img src="./docs/screenshots/dashboard-en.png" alt="英文总览控制台" />
    </td>
    <td width="50%">
      <strong>AI 一键演习向导</strong><br />
      <img src="./docs/screenshots/quick-launch.png" alt="AI 一键演习向导" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>演习活动实时监控与事件流水</strong><br />
      <img src="./docs/screenshots/campaign-detail.png" alt="演习活动详情" />
    </td>
    <td width="50%">
      <strong>目标群组主从双栏治理</strong><br />
      <img src="./docs/screenshots/targets.png" alt="目标群组管理" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>左侧分栏系统设置中心</strong><br />
      <img src="./docs/screenshots/settings.png" alt="系统设置中心" />
    </td>
    <td width="50%">
      <strong>内置全屏 AI 助手（14 项工具调用）</strong><br />
      <img src="./docs/screenshots/chat.png" alt="内置 AI 助手" />
    </td>
  </tr>
</table>

---

## 快速开始

### 1. 克隆项目并配置环境变量

```bash
git clone https://github.com/canc3s/PhishGuard.git
cd PhishGuard
cp .env.example .env
```

生成随机安全密钥并填入 `.env`：

```bash
# 生成 JWT 签名密钥 SECRET_KEY
openssl rand -hex 32

# 生成凭据加密密钥 FERNET_KEY
python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

将 `.env` 中的 `PHISH_BASE_URL` 设置为目标收件人可访问的 `phish-server` 地址（例如 `http://your-server-ip:8080` 或 `https://sim.example.com`，**末尾不加斜杠**）。

### 2. 启动全部容器服务

```bash
docker-compose up -d --build
```

启动后将自动拉起 `nginx`、`frontend`、`backend`、`phish-server`、`worker`、`beat`、`harvester`、`postfix`、`postgres`、`redis` 全部服务。

### 3. 创建自定义管理员账号（自动生成强随机密码）

```bash
# 交互式输入自定义用户名，自动生成 20 位高强度随机密码
docker-compose exec backend python create_admin.py

# 或直接通过参数指定用户名
docker-compose exec backend python create_admin.py --username secadmin
```

脚本会在终端打印生成的用户名与随机密码（仅展示一次，请妥善保存）。如需重置已有管理员密码，可追加 `--reset` 参数。

### 4. 登录控制台

打开浏览器访问 `http://localhost`（如使用 OrbStack 可访问 `https://nginx.phishguard.orb.local/`），使用刚刚创建的管理员账号登录。点击右上角 **EN / 中文** 可随时切换界面语言。

---

## 完整使用指南

### 第一步：配置基础地址与 AI 模型
1. 进入左侧菜单 **系统设置 → 基础与访问**，确认「演习链接基础地址」为收件人可真实访问的地址（不加末尾斜杠）。
2. 进入 **系统设置 → AI 与 Webhook**，填入 OpenAI / DeepSeek / Qwen / 自建 vLLM 的 `Base URL`、`API Key` 与 `Model`，点击 **测试连通性** 通过后保存（即时生效，无需重启）。

### 第二步：准备发件配置与目标群组
1. **SMTP 配置**：系统默认内置 `Postfix` 发件服务；如需使用企业外部 SMTP 中继，进入 **SMTP 配置 → 新建配置**，填写服务器地址、端口与 TLS/SSL 选项，并点击 **测试** 验证连通性。
2. **目标群组**：进入 **目标群组 → 新建群组**，支持三种方式导入目标：
   - **CSV 批量导入**（表头支持 `email,first_name,last_name,department`）
   - **手动粘贴导入**（每行一个邮箱，自动执行跨域同前缀去重）
   - **OSINT 自动采集**：在 **邮箱采集** 中输入目标域名，采集完成后一键导入指定群组。

### 第三步：发起一次 AI 一键演习
1. 点击顶栏或左侧菜单的 **一键演习**。
2. **步骤 1（场景描述）**：填写活动名称、选择发件配置与目标群组、输入演习主题描述（如“模拟 IT 服务台通知员工进行年度邮箱安全合规验证”）并勾选落地页表单字段，点击 **AI 生成演习内容**。
3. **步骤 2（AI 生成预览）**：在「邮件模板」与「落地页」标签页中直接查看实时沙箱效果，可手工微调源码，或在底部输入框向 AI 发送修改指令（如“语气更正式、落地页改为企业统一门户风格”）重新生成。
4. **步骤 3（投递设置）**：配置起止时间、每日发送窗口与发送星期，点击 **确认发起演习**。

### 第四步：实时监控与演习复盘报告
1. 进入 **演习活动** 点击对应活动，实时查看 **总目标 / 已发送 / 已开信 / 已点击 / 已提交 / 已举报** 六维数据、目标状态表、表单提交字段与事件流水；支持随时 **调整时间 / 暂停 / 恢复 / 立即发送 / 导出 CSV**。
2. 如需部门维度分析，在 **员工数据** 页面上传包含 `email,username,emp,t1,t2,t3,t4` 的员工 CSV 后，进入 **演习报告** 即可查看四级组织树汇总、风险分布条，并一键导出 `.xlsx` 管理层汇报表格。

---

## 进阶配置

### 透明反向代理落地页（适配 SPA / SSO）
在 **落地页 → 新建落地页** 中选择 **透明代理** 模式，填写目标门户 URL（如 `https://mail.example.com`）。`phish-server` 将实时流式转发目标站点并自动重写资源链接、表单动作与 Cookie，点击列表中的 **预览** 按钮可在沙箱模式下验证渲染效果。

### 一键 SSH 反向隧道暴露公网 HTTPS
若内网部署且希望快速通过公网域名提供 HTTPS 落地页：
1. 准备一台已将域名解析到其公网 IP 的 VPS。
2. 进入 **系统设置 → SSH 隧道**，填写 SSH 主机、端口、用户名，输入一次性 SSH 密码点击 **自动初始化密钥**（密钥将加密存库，密码不落盘）。
3. 填写远端监听端口与绑定域名，保存后点击 **启动隧道**，系统会自动拉起反向隧道并配置 Caddy 申请 HTTPS 证书，同时自动更新 `phish_base_url`。

### 接入企业标准 CAS 2.0/3.0 单点登录
1. 先在 **系统设置 → 基础与访问 → 用户访问白名单（CAS 模式）** 中添加允许登录的管理员用户名（每行一个）。
2. 在 `.env` 中配置 `CAS_SERVER_URL=https://your-cas.example.com/cas/`，然后重启后端：
   ```bash
   docker-compose up -d backend
   ```
3. 登录页将自动切换为企业 SSO 模式，回调地址由网关请求头自动推导，兼容 Apereo CAS 及各类标准 CAS Server。

### Webhook 事件验签
在 **系统设置 → AI 与 Webhook** 配置接收地址与签名密钥后，每次演习事件或服务健康告警都会附带以下请求头：
- `X-PhishGuard-Event`：事件类型（`Email Opened` / `Clicked Link` / `Submitted Data` / `Reported` / `PhishServerAnomaly` / `Test`）
- `X-PhishGuard-Signature`：`sha256=<HMAC-SHA256(secret, raw_body)>`

---

## 环境变量参考

| 变量名 | 必填 | 说明 |
| :--- | :---: | :--- |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | 是 | PostgreSQL 数据库连接凭据 |
| `SECRET_KEY` | 是 | JWT 签名密钥（建议 32 字节以上随机十六进制串） |
| `FERNET_KEY` | 是 | 加密存储 SMTP 密码与 SSH 私钥的 Fernet 密钥 |
| `PHISH_BASE_URL` | 是 | `phish-server` 外部访问基础地址（末尾不加斜杠） |
| `PHISH_SERVER_PORT` | 否 | `phish-server` 宿主机暴露端口（默认 `8080`） |
| `PHISH_CPU_LIMIT` / `PHISH_MEM_LIMIT` | 否 | `phish-server` 资源配额上限（默认 `2.0` / `512M`） |
| `OPENAI_BASE_URL` / `OPENAI_API_KEY` / `OPENAI_MODEL` | 否 | 默认 OpenAI 兼容大模型配置（可在后台热修改） |
| `CAS_SERVER_URL` | 否 | 标准 CAS 2.0/3.0 认证地址（配置后启用 SSO 登录） |
| `DEPT_SYNC_API_URL` / `DEPT_SYNC_API_TOKEN` | 否 | 可选企业内部组织架构同步接口地址与认证 Token |
| `POSTFIX_HOSTNAME` / `POSTFIX_RELAYHOST` | 否 | 内置 Postfix 邮件中继主机名与上游中继配置 |

OSINT 采集数据源密钥可参考 [harvester-config/api-keys.yaml.example](./harvester-config/api-keys.yaml.example)，也可直接在 Web 界面的 **邮箱采集 → API 密钥** 中配置。

---

## 本地开发与贡献

```bash
# 前端本地开发
cd frontend
npm install
npm run dev      # 启动开发服务器 (:3000)
npm run build    # 构建生产包
```

- 欢迎提交 Issue 和 Pull Request，详情请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。
- 安全漏洞反馈与合规说明请查阅 [SECURITY.md](./SECURITY.md)。

### 致谢
- 灵感参考自 [Gophish](https://getgophish.com/)
- 邮箱情报采集基于 [theHarvester](https://github.com/laramies/theHarvester)
- 前端界面基于 [Ant Design 5](https://ant.design/)

### 开源协议
本项目基于 [GNU Affero General Public License v3.0](./LICENSE) 协议开源。
