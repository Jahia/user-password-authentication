# user-password-authentication Changelog

## 0.3.2

* Fixed the sign-in after an upgrade that leaves the previous version of user-password-authentication installed.
  A module that adds its own MFA factor still needs that previous version to be uninstalled.

## 0.3.1

### New Features

* Set default login URL to empty in the Jahia UPA module configuration (#162)

  By default, the `loginUrl` setting is now empty when the module is installed. This means its `LoginUrlProvider` is disabled by default, ensuring that existing installations are not affected by unexpected login redirections. To enable the custom login redirection, specify your desired login page URL in the configuration.

### Bug Fixes

* Hardened how the login page handles the page users are sent to after signing in.

* Enable automatic cache flushing when updating the login URL in the Jahia UPA module (#162)

  When you update the `loginUrl` in the Jahia UPA module configuration, the system now automatically flushes the HTML output caches. This ensures that any pages previously rendered and cached using `org.jahia.services.render.URLGenerator.getLogin()` will immediately reflect the new login URL, preventing users from seeing outdated login pages.

* Deprecated the session context constructor without a user path, for removal in a future version.
  A custom MFA factor resolves the signed-in user from its path, as the documentation describes.

* Added maven.jahia.com to the Maven repositories user-password-authentication uses to download its dependencies.

* Added documentation in the configuration file (#169)

* Remove margin for below password field (#165)

* Fixed the sign-in of site users from the login page of their site.
  This includes the language-prefixed and /cms/render URLs of the page.

* Fixed the login form so it signs in with the username and password that the browser fills in when the page loads (#182)

## 0.2.0

* The module now requires Jahia 8.2.3.0 or later.

## 0.1.9

* First public release of the module.
