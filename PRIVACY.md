# Privacy Policy

**Last updated:** December 17, 2026

**Extension name:** Proxy Switcher

## Summary

Proxy Switcher does not collect, transmit, sell, or share user data with the developer or with third parties.

All proxy settings and credentials entered by the user are stored only on the user's device inside the Chrome profile.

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

- proxy type, host, port, and username
- proxy password in `chrome.storage.local`
- connection state and local error messages required for the extension to function
- a disclaimer acceptance flag
- hashed proxy endpoints and salted login fingerprints in session memory to detect possible reuse of cached credentials

This information is not transmitted to the developer.

The parsed proxy settings (scheme, host, port, username, and password) are stored locally in `chrome.storage.local`.

When you click the copy button, only the active proxy host is written to your clipboard.

## Password storage behavior

- The proxy password is stored locally in your Chrome profile so the proxy can reconnect automatically after a browser restart
- Stored passwords are not encrypted by the extension
- Do not use this extension on shared or untrusted devices
- If the proxy was on when the browser closed, the extension reconnects it automatically on the next start
- **Forget saved data** removes the stored proxy, password, and error state at any time
- For authenticated proxies, Incognito tabs use the proxy only when you enable **Allow in Incognito** in Chrome's extension settings

## Data sharing

We do not share user data with third parties.

The extension does not include analytics SDKs, advertising SDKs, or remote configuration services.

## Network requests

The extension makes no network requests of its own. It only tells Chrome which proxy to use.

For up to 25 seconds after switching servers, the extension checks top-level HTTP(S) navigation events for proxy failures so it can restore the previous server. It checks the destination host locally to exclude direct connections and keeps only temporary request IDs for matching these events. No visited URLs or browsing history are saved.

## Remote code

The extension does not load remote code. All extension code is packaged locally with the extension.

## Permissions

The extension requests Chrome permissions only to:

- apply and clear the user's proxy configuration
- store user preferences and credentials locally
- respond to proxy authentication challenges for the configured proxy
- detect a failed proxy switch during top-level navigation

These permissions are not used to collect browsing history or monitor website activity for the developer.

## User responsibility

You are responsible for:

- providing your own proxy server details
- complying with applicable laws
- complying with website terms of service
- complying with your proxy provider's terms

## Data deletion

You can remove locally stored proxy settings and credentials at any time using **Forget saved data** in the extension popup.

Forget also removes the login fingerprints. A hashed marker for each previously used authentication endpoint stays in session memory to prevent accidental reuse. The extension cannot clear Chrome’s own proxy login cache. Fully quit and reopen Chrome before changing accounts on the same server.

Uninstalling the extension removes extension storage from your browser profile.

## Children

This extension is not directed to children under 13, and we do not knowingly collect personal information from children.

## Changes

If this privacy policy changes, the updated version will be included with the extension package and published with future releases.

The same policy is published at https://sugarufc.github.io/Chrome-proxy-extension/privacy.html.

## Contact

**Support contact:** aslan5775@gmail.com  
**Repository:** https://github.com/sugarufc/Chrome-proxy-extension
