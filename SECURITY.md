# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.x` | Yes |

## Security Model

Ambrotype is designed as a **local-first desktop utility**:

- **Loopback Binding by Default:** `run.py` binds to `127.0.0.1:8000` by default. Avoid exposing the server directly to untrusted public networks without authentication and a reverse proxy.
- **Path-Traversal Guards:** All `/api/image/{job_id}/{filename}` requests are strictly validated against path traversal (`..`, path separators, and symlink escapes outside the job directory) in `backend/services/imaging.py`.
- **URL Validation:** Discovery and capture endpoints accept only `http://` and `https://` URLs with valid hostnames (`backend/config.py`).
- **Local Browser Execution:** Headless Chrome renders user-supplied URLs locally on your machine. Treat untrusted URLs with the same care as opening them in a local browser.
- **No External Telemetry:** Ambrotype does not transmit captured screenshots, URLs, or usage analytics to any third-party service.

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report them privately via [GitHub Security Advisories](https://github.com/rajshaurya2005/ss-website/security/advisories/new) with:

- A clear description of the vulnerability and potential impact
- Minimal reproduction steps or proof-of-concept request
- Affected version and environment details

Maintainers will acknowledge receipt promptly and coordinate a fix and disclosure timeline with you.
