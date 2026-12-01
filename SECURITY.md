# Security policy

## Reporting a vulnerability

Report vulnerabilities privately through GitHub's private vulnerability
reporting: open the repository's **Security** tab and choose **Report a
vulnerability**. Please do not open a public issue, pull request or
discussion for a suspected vulnerability.

Include what you found, how to reproduce it, and what an attacker gains.
Leave out real credentials, session cookies, tokens and unredacted logs; a
description of where they appear is enough.

## Supported versions

Security fixes go into the latest release (the newest `vX.Y.Z` tag on
[Releases](https://github.com/Xore-Inc/apiary-dashboard/releases)) and into
`main`. Older releases are not patched; upgrade to the latest release.

## Scope

This repository is the APIARY operator dashboard (the browser UI and its
server functions). The backend tier, sensors and sandboxes live in
[Xore-Inc/APIARY](https://github.com/Xore-Inc/APIARY), which has its own
policy. Expected honeypot behaviour shown in the dashboard (attacker
sessions, captured payloads, decoy credentials) is not a vulnerability in
itself.
