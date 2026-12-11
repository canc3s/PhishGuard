<div align="center">

# PhishGuard

**AI-Native, Physically Isolated Open-Source Security Awareness & Phishing Simulation Platform**

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](./LICENSE)
[![React 18 + Ant Design 5](https://img.shields.io/badge/Frontend-React%2018%20%2B%20Ant%20Design%205-1677ff.svg)](./frontend)
[![FastAPI + Celery](https://img.shields.io/badge/Backend-FastAPI%20%2B%20Celery-009688.svg)](./backend)
[![PostgreSQL + Redis](https://img.shields.io/badge/Storage-PostgreSQL%2015%20%2B%20Redis%207-336791.svg)](./docker-compose.yml)
[![Docker Compose](https://img.shields.io/badge/Deploy-Docker%20Compose-2496ed.svg)](./docker-compose.yml)

[简体中文](./README.md) | **English**

<br />

<img src="./docs/screenshots/dashboard-en.png" alt="PhishGuard Dashboard Overview" width="100%" />

</div>

---

> [!IMPORTANT]
> **Authorized Use Only**: PhishGuard is built strictly for authorized internal security awareness training and red/blue team exercises. Never target individuals or organizations without explicit written permission. See [SECURITY.md](./SECURITY.md).

---

## Why PhishGuard?

Traditional phishing simulation tools require tedious manual HTML authoring, break on modern SPA/SSO portals, expose admin panels alongside tracking endpoints, and lack org-level reporting. **PhishGuard** redesigns the full simulation lifecycle from the ground up:

| Capability | Traditional Tools | PhishGuard |
| :--- | :--- | :--- |
| **Content Creation** | Manual HTML/CSS authoring | **AI Quick Launch**: generate matched email + landing page in 1 prompt with AI self-check & iterative refinement |
| **Operations Copilot** | Click through nested menus | **Built-in SSE AI Assistant** with **14 live tools** to query stats, launch/pause campaigns, and trigger harvests |
| **Recurring Drills** | Manual cloning every month | **Autonomous Routine Drills**: Cron-scheduled campaigns where AI invents fresh scenarios automatically |
| **Modern Login Pages (SPA / SSO)** | Static HTML clones often break | **Streaming Reverse-Proxy Mode**: live HTML/JS/Cookie/Redirect rewriting for OWA, M365, and SSO portals |
| **Security Architecture** | Single monolith process | **Physically Isolated Dual FastAPI Services**: victim traffic never touches the admin control plane |
| **Public HTTPS Exposure** | Manual VPS + Nginx + Certbot | **Built-in SSH Reverse Tunnel + Caddy Auto-HTTPS** managed directly from the Web UI |
| **Target Discovery & Dedup** | Manual CSV only | **Integrated `theHarvester` OSINT** (30+ sources) + cross-domain same-prefix deduplication & whitelisting |
| **Executive Reporting** | Raw CSV logs | **4-Tier Department Tree (`T1→T4`)** risk attribution, visual risk bar, and one-click `.xlsx` export |
| **UI & Localization** | Legacy Bootstrap / English only | **Ant Design 5 Pro Console** with instant **English / 简体中文** switching and responsive mobile layout |

---

## Architecture

### Physically Isolated Microservices

PhishGuard separates the **Admin Control Plane (`backend`)** from the **Victim-Facing Tracking Plane (`phish-server`)** into two independent FastAPI processes with zero shared routes or DB sessions, communicating exclusively via PostgreSQL rows:

```mermaid
flowchart TB
    subgraph Client["Entry Points"]
        Admin(["Security Operator / Browser"])
        Target(["Simulation Target / Recipient"])
    end

    subgraph ControlPlane["Admin Control Plane (Internal)"]
        Nginx["Nginx Gateway (:80)<br/>/api/* → backend · / → frontend"]
        Frontend["Frontend SPA<br/>React 18 + Ant Design 5<br/>Bilingual Console (ZH / EN)"]
        Backend["Backend API (FastAPI)<br/>JWT / CAS SSO · Fernet Crypto<br/>AI Engine · Orchestration · Reports"]
    end

    subgraph AsyncPlane["Async Scheduling & OSINT Plane"]
        Worker["Celery Worker<br/>Staggered Send · Retries · Dept Sync"]
        Beat["Celery Beat (DatabaseScheduler)<br/>Routine Drills · Scheduled Harvest · Health Monitor"]
        Harvester["theHarvester REST (:5000)<br/>30+ OSINT Sources"]
        SMTP["Postfix / External SMTP<br/>TLS / SSL Delivery"]
    end

    subgraph PublicPlane["Victim-Facing Tracking Plane (Isolated)"]
        PhishServer["phish-server (FastAPI :8080)<br/>Tracking Pixel /t · Static Pages<br/>Reverse Proxy · /report · Per-IP Rate Limit"]
        Tunnel["Optional: SSH Reverse Tunnel + Caddy<br/>Automated HTTPS Public Exposure"]
    end

    subgraph Storage["Data & Broker"]
        PG[("PostgreSQL 15<br/>Campaigns & Telemetry")]
        Redis[("Redis 7<br/>Celery Broker & Cache")]
    end

    subgraph External["External Integrations (Optional)"]
        LLM["OpenAI-Compatible LLM<br/>OpenAI / DeepSeek / Qwen / vLLM"]
        Webhook["Webhooks & SIEM<br/>HMAC-SHA256 Signed"]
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

### End-to-End Simulation Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Security Operator
    participant UI as PhishGuard Console
    participant LLM as LLM Provider
    participant Celery as Celery Worker / Beat
    participant Target as Recipient
    participant Phish as phish-server (Isolated)

    Admin->>UI: Describe scenario (Quick Launch) or set Cron (Routine Drill)
    UI->>LLM: Generate email template + landing page in parallel (with self-check)
    LLM-->>UI: Return editable HTML & live sandbox preview
    Admin->>UI: Configure send window & target group, then launch
    UI->>Celery: Stagger per-recipient ETAs across business hours & weekdays
    Celery->>Target: Deliver email with unique rid link & tracking pixel
    Target->>Phish: Open (/t) → Click → Submit Form / Report (/report)
    Phish-->>UI: Persist events & fire HMAC-SHA256 Webhook notifications
    Admin->>UI: Review conversion funnel, T1-T4 dept attribution & export Excel
```

---

## Core Highlights

- **Full-Lifecycle AI Engine**: Works with OpenAI, DeepSeek, Qwen, or self-hosted vLLM (hot-reloaded in Settings UI). Powers the **3-Step Quick Launch Wizard**, **Cron-driven Routine Drills**, and the **SSE AI Assistant** with 14 live tools.
- **Dual-Mode Landing Pages**: Host static HTML or stream-proxy live web portals (rewriting HTML/CSS/JS/cookies/redirects) for modern SPAs & SSO logins, plus zero-pollution `/preview/{id}` QA mode.
- **Zero-Trust Physical Isolation**: Separate `backend` and `phish-server` FastAPI services, live-configurable per-IP rate limits, Docker CPU/memory limits, automated health monitoring, and Fernet-encrypted credentials.
- **Human-Like Staggered Delivery**: Randomized per-recipient scheduling within business-hour windows & weekdays, exponential backoff retries (`60s × 2ⁿ`), live rescheduling, instant "Send Now", and built-in Postfix.
- **OSINT Harvesting & Executive Reporting**: Integrated `theHarvester` (30+ sources), cross-domain same-prefix deduplication, whitelisting, and 4-tier org tree (`T1–T4`) Excel (`.xlsx`) reports.
- **One-Click SSH Tunnel, Webhooks & CAS SSO**: Automated SSH reverse tunnel + Caddy HTTPS, HMAC-SHA256 webhooks (`X-PhishGuard-Signature`), standard CAS 2.0/3.0 SSO with user whitelisting, and personal API tokens.

---

## Screenshots

<table>
  <tr>
    <td width="50%">
      <strong>Chinese Dashboard (One-Click ZH / EN Toggle)</strong><br />
      <img src="./docs/screenshots/dashboard-zh.png" alt="Dashboard ZH" />
    </td>
    <td width="50%">
      <strong>AI Quick Launch Wizard</strong><br />
      <img src="./docs/screenshots/quick-launch.png" alt="AI Quick Launch" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Live Campaign Telemetry & Timeline</strong><br />
      <img src="./docs/screenshots/campaign-detail.png" alt="Campaign Detail" />
    </td>
    <td width="50%">
      <strong>Master-Detail Target Group Governance</strong><br />
      <img src="./docs/screenshots/targets.png" alt="Target Groups" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Pro Settings Center (General / AI / Security / SSH Tunnel)</strong><br />
      <img src="./docs/screenshots/settings.png" alt="System Settings" />
    </td>
    <td width="50%">
      <strong>Full-Screen AI Assistant (14 Platform Tools)</strong><br />
      <img src="./docs/screenshots/chat.png" alt="AI Assistant" />
    </td>
  </tr>
</table>

---

## Quick Start

### 1. Clone & Configure

```bash
git clone https://github.com/canc3s/PhishGuard.git
cd PhishGuard
cp .env.example .env
```

Generate strong secrets and update `.env`:

```bash
# SECRET_KEY
openssl rand -hex 32

# FERNET_KEY
python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Set `PHISH_BASE_URL` to the externally reachable address of `phish-server` (e.g. `http://your-server-ip:8080` or `https://sim.example.com`, no trailing slash).

### 2. Launch with Docker Compose

```bash
docker-compose up -d --build
```

### 3. Create Your Custom Admin Account

```bash
# Interactive prompt (custom username + auto-generated 20-char strong password)
docker-compose exec backend python create_admin.py

# Or pass a custom username directly
docker-compose exec backend python create_admin.py --username secadmin
```

Save the generated password printed once in your terminal (use `--reset` to rotate later), then open `http://localhost` to sign in.

---

## User Guide

1. **Configure Base URL & LLM**: In **Settings → General & Access**, verify `phish_base_url`. Under **Settings → AI & Webhooks**, add your OpenAI-compatible `Base URL`, `API Key`, and `Model` and click **Test Connection**.
2. **Prepare SMTP & Targets**: Use the built-in Postfix profile or add an external TLS/SSL SMTP relay in **SMTP Profiles**. Create a group in **Target Groups** and import recipients via CSV, paste, or **Email Harvest** (OSINT).
3. **Launch via AI Quick Launch**: Open **Quick Launch**, describe your simulation scenario, review/refine the live sandbox previews for both email and landing page, set your delivery window, and launch.
4. **Track & Report**: Monitor live metrics and event timelines in **Campaigns**. Import your employee directory CSV (`email,username,emp,t1,t2,t3,t4`) under **Employees** to unlock 4-tier department attribution and `.xlsx` exports in **Reports**.
5. **Optional Enterprise Integrations**: Enable **SSH Tunnel** (auto Caddy HTTPS), **Webhooks** (`X-PhishGuard-Signature`), or standard **CAS 2.0/3.0 SSO** (`CAS_SERVER_URL` + Settings whitelist).

---

## Configuration Reference

| Variable | Required | Description |
| :--- | :---: | :--- |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | Yes | PostgreSQL database credentials |
| `SECRET_KEY` | Yes | JWT signing key (32+ bytes hex) |
| `FERNET_KEY` | Yes | Fernet key for encrypting SMTP & SSH secrets at rest |
| `PHISH_BASE_URL` | Yes | External base URL of `phish-server` (no trailing slash) |
| `PHISH_SERVER_PORT` | No | Host port for `phish-server` (default `8080`) |
| `OPENAI_BASE_URL` / `OPENAI_API_KEY` / `OPENAI_MODEL` | No | Default OpenAI-compatible LLM settings (hot-editable in UI) |
| `CAS_SERVER_URL` | No | Standard CAS 2.0/3.0 server URL (enables SSO when set) |
| `DEPT_SYNC_API_URL` / `DEPT_SYNC_API_TOKEN` | No | Optional directory API for syncing employee org tiers |
| `POSTFIX_HOSTNAME` / `POSTFIX_RELAYHOST` | No | Built-in Postfix SMTP relay settings |

---

## Local Development & Contributing

```bash
cd frontend
npm install
npm run dev      # Dev server on :3000
npm run build    # Production build
```

- See [CONTRIBUTING.md](./CONTRIBUTING.md) and [SECURITY.md](./SECURITY.md).
- Licensed under [GNU AGPL-3.0](./LICENSE).
