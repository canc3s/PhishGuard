# Security Policy / 安全策略

## Authorized Use Disclaimer / 授权使用声明

PhishGuard is intended **exclusively for authorized security awareness training, phishing simulations, and defensive red/blue team exercises**. Using this software against systems or individuals without explicit prior written authorization is illegal and strictly prohibited.

PhishGuard **仅限用于经明确授权的企业内部安全意识培训、钓鱼演习与红蓝对抗测试**。严禁在未经书面授权的情况下对任何外部主体或个人使用本工具。

## Reporting a Vulnerability / 漏洞反馈

If you discover a security vulnerability in PhishGuard, please **do not** open a public GitHub issue.

1. Use GitHub's **Private Vulnerability Reporting** feature on the repository Security tab, or contact the maintainers privately.
2. Include a clear description of the vulnerability, reproduction steps, affected components, and potential impact.
3. We aim to acknowledge reports within 48 hours and coordinate a fix before public disclosure.

## Operational Security Checklist / 部署安全检查清单

- Always generate unique `SECRET_KEY` and `FERNET_KEY` values in `.env`.
- Never commit `.env` or populated `harvester-config/api-keys.yaml` files.
- Keep `phish-server` isolated from the admin `nginx` gateway.
- Enable HTTPS/TLS in production and configure rate limits under **Settings → Rate Limit & Monitor**.
- Create a custom admin username via `create_admin.py` (which generates a strong random password automatically), or enable CAS SSO.
