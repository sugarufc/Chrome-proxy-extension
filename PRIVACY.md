# Privacy Policy

**Last updated:** December 27, 2026

**Extension name:** Proxy Switcher

## Summary

The developer does not collect, sell or share your proxy settings, credentials or browsing activity.

From version 4.4.0, applying a proxy automatically saves its address and login on this device without encryption. In 4.3.1 and 4.3.2, new logins were session-only unless explicitly saved. Versions 4.2.x and 4.3.0 saved logins locally without encryption. Updates do not remove previously saved logins.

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

- proxy type, host and port for each saved profile and the current selection
- username and password (including tokens) for each applied proxy in `chrome.storage.local` as of version 4.4.0
- connection state and local error messages required for the extension to function
- a disclaimer acceptance flag
- salted login fingerprints in session memory and hashed proxy endpoints in local storage to detect possible reuse of cached credentials

This information is not transmitted to the developer.

Saved profiles survive browser restarts. Session-only credentials from versions 4.3.1 and 4.3.2 expire on update and must be entered again if needed. HTTP does not encrypt the connection to the proxy; use an HTTPS proxy if available.

When you click the copy button, only the active proxy host is written to your clipboard.

## Password storage behavior

- Pasted credentials are visible during entry. Saved passwords and standalone tokens are masked when you reopen the popup, but anyone using this Chrome profile can reveal them
- Pasting alone does not save. Applying a proxy saves its credentials without encryption, even if a later connection fails. Switching off does not delete data
- From 4.4.1, editing a saved login keeps one previous login for that profile locally without encryption until a successful non-local, uncached page load, undo or deletion. The backup can survive a browser restart
- Do not use this extension on shared or untrusted devices
- An enabled route is reapplied at startup. If its session login expired, re-enter credentials or turn the proxy off
- **Forget saved data** lets you remove the current profile or all profiles, including credentials. Either action switches off the proxy
- For authenticated proxies, Incognito tabs use the proxy only when you enable **Allow in Incognito** in Chrome's extension settings

## Data sharing

Chrome routes traffic through the proxy you choose, except for bypassed destinations. Your proxy provider can receive your proxy credentials and see connection information, including destination hosts. Check the provider's privacy policy before using its service.

The extension does not include analytics SDKs, advertising SDKs, or remote configuration services.

## Network requests

The extension makes no network requests of its own. It does not send test requests. Clicking the website link in the popup opens the site in a new browser tab.

Chrome delivers top-level HTTP(S) navigation events to the extension. To show connection status, the extension checks the destination host locally to exclude bypasses and matches temporary request IDs with response or error codes. No visited URLs or browsing history are saved.

The extension stores the last verified proxy address locally while enabled, so consecutive failed switches can return to it. Each switch has a recovery window of up to 25 seconds in worker memory. **Forget saved data** cancels recovery.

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

Deleting a profile removes its login fingerprint. Deleting all profiles also clears session data. Disclaimer acceptance and hashed authentication endpoints (scheme, host and port, not the login) remain locally. Endpoint markers survive extension reloads and are cleared at the next browser startup.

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
