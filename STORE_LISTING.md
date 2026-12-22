# Chrome Web Store Listing Draft

## Positioning

Chrome proxy switcher for user-provided HTTP/HTTPS proxies.

## Short description

Configure Chrome to use your own HTTP or HTTPS proxy.

## Full description

For version 4.3.1. Paste the block below into the store as is (plain text, `•` bullets).

```text
Proxy Switcher is a single-purpose Chrome extension for applying a user-provided proxy configuration inside Chrome.

What it does:
• Accepts your proxy as a single string: scheme://user:pass@host:port, user:pass@host:port, host:port, or host:port:user:pass (use an explicit URL with percent-encoded credentials for ambiguous inputs)
• Turns the proxy on and off with one toggle or the Alt+Shift+P keyboard shortcut, and switches to a new proxy in one click
• Restores an enabled route after restart. Save the login for automatic authentication or enter it again.
• Always connects local addresses (localhost, 127.0.0.1) directly
• Sends your proxy login only to your proxy, never to websites
• Avoids breaking Incognito tabs when "Allow in Incognito" is off for authenticated proxies
• Shows connection status based on your page loads. Can restore the previous working server if a switch fails within 25 seconds. No test requests.
• Warns about cached logins. Fully quit and reopen Chrome before changing accounts on the same proxy.
• Follows your system's light or dark theme
• Keeps new logins in memory by default. Saving a login across restarts stores it unencrypted on your device. "Forget saved data" removes the saved proxy and login. Do not use on shared computers.

What it does not do:
• It does not provide proxy servers
• It does not collect browsing history
• It does not send your credentials to the developer
• It does not include analytics or remote code
• It makes no network requests of its own

You are responsible for complying with applicable laws, website terms of service, and your proxy provider's terms.

Supported proxy types: HTTP and HTTPS. SOCKS is not supported.
```

## Single purpose

Configure Chrome to use a user-provided HTTP or HTTPS proxy.

## Category

Productivity

## Permissions justification

### proxy

Required to apply and clear the user's proxy configuration in Chrome.

### storage

Required to save proxy settings and locally stored credentials/preferences on the user's device.

### webRequest

Required to handle proxy authentication challenges and detect proxy failures and recovery on top-level navigations.

### webRequestAuthProvider

Required to provide username and password to the configured proxy when Chrome requests proxy authentication.

### Host permission: `<all_urls>`

Required because Chrome proxy authentication callbacks can occur for requests routed through the configured proxy across websites loaded in the browser.

This permission is not used to collect browsing history or transmit user data to the developer.

## Chrome Web Store Privacy Practices

Use these notes to review the dashboard disclosures against the published policy. The developer receives no telemetry. The extension still handles authentication information and processes navigation events locally.

| Data or activity   | Handling                                                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Authentication     | Chrome can supply credentials to the user-selected proxy, never to websites or the developer.                                      |
| Browsing activity  | Top-level HTTP(S) hosts and request outcomes are processed locally for status and recovery. No URLs or browsing history are saved. |
| Proxy provider     | Chrome routes non-bypassed traffic to the user's chosen server. The provider can see connection information.                       |
| Developer services | No analytics, traffic collection, developer-operated proxy servers or remote code.                                                 |

### Locally stored data

- proxy scheme
- proxy host
- proxy port
- proxy username and password (session-only by default, optionally persisted locally without encryption)
- connection status, error messages and disclaimer acceptance
- local hashed endpoint markers until browser startup and session-only salted login fingerprints to detect cached login conflicts

The developer does not receive, transmit, sell, or store this data on external servers.

## Privacy practices summary

- Developer does not collect user data
- Local-only credential storage on the user's device
- No analytics
- No remote code

Verify that the public policy matches `PRIVACY.md` before submission.

- Privacy policy URL: https://sugarufc.github.io/Chrome-proxy-extension/privacy.html

## Support / contact

Before publishing, you may replace this with a dedicated support inbox or privacy-policy domain.

- Support email: aslan5775@gmail.com
- Privacy policy URL: https://sugarufc.github.io/Chrome-proxy-extension/privacy.html
- Repository: https://github.com/sugarufc/Chrome-proxy-extension

## Disclaimer for store listing

This extension only configures Chrome to use the proxy you provide. It does not provide proxy servers, network infrastructure, or access to restricted services. You are responsible for using your proxy in compliance with applicable laws, website terms, and your proxy provider's rules.

## Store graphics

The screenshots show the English 4.3.1 popup. The connected example uses a local HTTPS test proxy and disposable credentials. No real account is shown.

| Asset            | File                                               | Size     | Use in Chrome Web Store |
| ---------------- | -------------------------------------------------- | -------- | ----------------------- |
| Overview         | `store-assets/screenshot-1-overview-1280x800.png`  | 1280×800 | Screenshot #1           |
| On               | `store-assets/screenshot-2-connected-1280x800.png` | 1280×800 | Screenshot #2           |
| Disclaimer       | `store-assets/screenshot-disclaimer-1280x800.png`  | 1280×800 | Screenshot #3           |
| Marquee promo    | `store-assets/promo-marquee-1400x560.png`          | 1400×560 | Marquee promo tile      |
| Small promo tile | `store-assets/promo-small-440x280.png`             | 440×280  | Small promo tile        |

## Screenshot captions

1. Overview — Paste your HTTP or HTTPS proxy and flip the switch.
2. On — Check the active proxy and choose whether to save the login, in light or dark mode.
3. Before you continue — Review how the extension handles your login before first use.

## Prohibited marketing phrases

Do not use wording that suggests hidden identity, restriction evasion, or access to blocked services.

## Approved positioning sentence

Chrome proxy switcher for user-provided HTTP/HTTPS proxies.
