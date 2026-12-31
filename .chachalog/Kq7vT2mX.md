---
# Allowed version bumps: patch, minor, major
user-password-authentication: patch
---

Fixed the sign-in after an upgrade that leaves the previous version of user-password-authentication installed.
A module that adds its own MFA factor still needs that previous version to be uninstalled.
