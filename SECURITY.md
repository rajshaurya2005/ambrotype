# Security Policy

## Security Model

Ambrotype is a **local-first utility**:

- **Loopback by default:** `run.py` binds to `127.0.0.1:8000`. Do not expose it directly to untrusted networks without authentication and a reverse proxy.
- **Path-traversal protection:** `/api/image/{job_id}/{filename}` rejects traversal sequences, path separators, and symlink escapes outside the job directory (`backend/services/imaging.py`).
- **URL validation:** Only `http://` and `https://` URLs with valid hostnames are accepted (`backend/config.py`).
- **Local browser execution:** Headless Chrome renders user-supplied URLs locally; treat untrusted URLs as you would in a normal browser.
- **No app telemetry:** Ambrotype does not send screenshots or usage data to a telemetry service. URLs are opened by your local Chrome instance and therefore sent to the websites you choose to capture. The UI loads Tailwind, fonts, and icons from external CDNs; those providers receive standard browser connection metadata, but Ambrotype does not send them captured screenshots or usage data.

## Reporting a Vulnerability

Do **not** open a public GitHub issue for security vulnerabilities.

Report privately via [GitHub Security Advisories](https://github.com/rajshaurya2005/ambrotype/security/advisories/new) with reproduction steps, impact, and environment details.
