---
# Allowed version bumps: patch, minor, major
user-password-authentication: patch
---

Deprecated the session context constructor without a user path, for removal in a future version.
A custom MFA factor resolves the signed-in user from its path, as the documentation describes.
