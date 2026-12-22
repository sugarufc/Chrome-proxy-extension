# Privacy Policy

**Last updated:** December 22, 2026

**Extension name:** Proxy Switcher

## Summary

The developer does not collect, sell or share your proxy settings, credentials or browsing activity.

Proxy Switcher stores settings and credentials only on your device. Starting with version 4.3.1, new logins stay in memory by default. Versions 4.2.x and 4.3.0 saved logins in the Chrome profile without encryption. Updating does not automatically remove those saved logins.

The extension supplies credentials to Chrome only for the configured proxy, never in response to website login prompts. Chrome may reuse cached credentials for that proxy.

## What this extension does

Proxy Switcher allows a user to configure Chrome to use a proxy server that the user provides. The extension applies local proxy settings inside Chrome and can supply proxy authentication credentials to the configured proxy when Chrome requests them.

This extension does not provide proxy servers or network infrastructure.

## Data we collect

We do not collect:

- proxy credentials
- browsing history
- visited URLs
- page content
- traffic content
- IP addresses
- device identifiers for analytics
- usage analytics
- crash reports sent to the developer

## Data stored locally on your device

The extension may store the following locally in Chrome extension storage on your device:

- proxy type, host, port, and a random identifier for a session login when applicable
- username and password (including tokens) in `chrome.storage.session` by default, or in `chrome.storage.local` if saved
- connection state and local error messages required for the extension to function
- a disclaimer acceptance flag
- salted login fingerprints in session memory and hashed proxy endpoints in local storage to detect possible reuse of cached credentials

This information is not transmitted to the developer.

The endpoint is stored in `chrome.storage.local`. Reloading, updating or disabling the extension or quitting Chrome ends the session. HTTP does not encrypt the connection to the proxy; use an HTTPS proxy if available.

When you click the copy button, only the active proxy host is written to your clipboard.

## Password storage behavior

- Choose Save login on this device to retain the username and password across restarts. On a saved proxy the choice takes effect immediately; on a draft it applies when you connect
- The extension does not encrypt persisted logins. Existing saved logins remain saved until you uncheck the option, replace them, or use Forget
- Do not use this extension on shared or untrusted devices
- An enabled route is reapplied at startup. If its session login expired, re-enter credentials or turn the proxy off
- **Forget saved data** removes the stored proxy, password, and error state at any time
- For authenticated proxies, Incognito tabs use the proxy only when you enable **Allow in Incognito** in Chrome's extension settings

## Data sharing

Chrome routes traffic through the proxy you choose, except for bypassed destinations. Your proxy provider can receive your proxy credentials and see connection information, including destination hosts. Check the provider's privacy policy before using its service.

The extension does not include analytics SDKs, advertising SDKs, or remote configuration services.

## Network requests

The extension makes no network requests of its own. It does not send test requests. Clicking the website link in the popup opens the site in a new browser tab.

Chrome delivers top-level HTTP(S) navigation events to the extension. To show connection status, the extension checks the destination host locally to exclude bypasses and matches temporary request IDs with response or error codes. No visited URLs or browsing history are saved.

During a switch, the extension may keep the previous working proxy and its login in memory to restore the connection if the new proxy fails. The recovery window lasts up to 25 seconds per switch. **Forget saved data** cancels recovery.

## Remote code

The extension does not load remote code. All extension code is packaged locally with the extension.

## Permissions

The extension requests Chrome permissions only to:

- apply and clear the user's proxy configuration
- store user preferences and credentials locally
- respond to proxy authentication challenges for the configured proxy
- detect proxy failures and recovery during top-level navigation

These permissions are not used to collect browsing history or monitor website activity for the developer.

## User responsibility

You are responsible for:

- providing your own proxy server details
- complying with applicable laws
- complying with website terms of service
- complying with your proxy provider's terms

## Data deletion

You can remove locally stored proxy settings and credentials at any time using **Forget saved data** in the extension popup.

In 4.3.1, this also removes session logins and login fingerprints. It preserves disclaimer acceptance and a hash of each authentication endpoint (scheme, host and port, not the login) in local storage. These markers survive an extension reload and are cleared at the next browser startup.

The extension cannot clear Chrome's own proxy login cache. Fully quit and reopen Chrome before changing accounts on the same server.

Uninstalling the extension removes extension storage from your browser profile.

## Children

This extension is not directed to children under 13, and we do not knowingly collect personal information from children.

## Changes

If this privacy policy changes, the updated version will be included with the extension package and published with future releases.

The same policy is published at https://sugarufc.github.io/Chrome-proxy-extension/privacy.html.

## Contact

**Support contact:** aslan5775@gmail.com  
**Repository:** https://github.com/sugarufc/Chrome-proxy-extension
