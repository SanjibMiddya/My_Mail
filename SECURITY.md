# Security Policy

## Supported Versions

Security fixes are prioritized for the latest version on the default branch and the latest published release.

## Reporting a Vulnerability

Please do not report security vulnerabilities in public issues.

Contact the repository owner privately through the GitHub profile: https://github.com/SanjibMiddya

Include a concise description, affected version or commit, impact, and steps to reproduce where safe. Do not include real user passwords, tokens, private emails, or personal data.

## Credential Safety

- Never commit account passwords, OAuth tokens, refresh tokens, keystores, signing passwords, or private keys.
- Revoke and rotate any credential that may have been exposed.
- Use GitHub Actions secrets for build signing credentials.
- Avoid sharing diagnostic logs that contain message bodies, email addresses, access tokens, or attachment contents.
