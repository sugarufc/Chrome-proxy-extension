# Proxy Switcher

Chrome proxy switcher for user-provided HTTP/HTTPS proxies.

**Repository:** https://github.com/sugarufc/Chrome-proxy-extension  
**Privacy policy:** https://github.com/sugarufc/Chrome-proxy-extension/blob/main/PRIVACY.md (the same text on GitHub
Pages: https://sugarufc.github.io/Chrome-proxy-extension/privacy.html, from `docs/privacy.html`)

## Purpose

Proxy Switcher lets a user configure Chrome to use a proxy server that the user already controls or has been given access to by their provider.

The extension applies proxy settings locally inside Chrome. It does not provide proxy infrastructure, network services, or remote servers.

## What the extension does

- Accepts one proxy per paste: `scheme://user:pass@host:port`, `user:pass@host:port`, `host:port`, or `host:port:user:pass`
- Turns the proxy on and off with a single toggle (or the `Alt+Shift+P` keyboard shortcut) and switches to a new proxy in one click while active
- Restores the enabled proxy and its saved login after Chrome restarts. If it was off, it stays off.
- Always connects to local addresses (`localhost`, `127.0.0.1`, `<local>`) directly, without the proxy
- Keeps Incognito tabs working when **Allow in Incognito** is off for authenticated proxies (`regular_only` scope)
- Answers authentication challenges only for the configured proxy. Repeated rejection stops automatic retries without intentionally switching to a direct connection.
- Automatically saves each applied proxy and login on this device without encryption. Do not use a shared Chrome profile.

## Input and switching

- Use HTTP or HTTPS. SOCKS is not supported. For ambiguous credentials use an explicit URL and percent-encode reserved characters in the username and password, e.g. `http://user%40example.org:p%40ss%3Aword@proxy.example:8080`. Use `%25` for a literal percent sign. Use this format for email usernames and numeric passwords. URL credentials must escape `@`, `/`, `?`, `#` and backslash. Ambiguous forms are rejected, not guessed. Use square brackets around IPv6 addresses. A token without a password uses `token:@host:port`.
- Paste a line and turn on the switch. When already connected, paste over the existing line and click **Switch** or press Enter. Pasting alone never saves or applies changes. Chrome accepting the configuration saves it, even if a later request fails.
- Each protocol, host and port combination is one profile. Reconnecting updates the login instead of duplicating the profile. The selector shows the host alone unless two addresses share it. Selecting a saved proxy switches an active route immediately. When off, selection changes the next proxy without connecting.
- Changing an existing login keeps one previous login for that endpoint until a qualifying page load succeeds. **Restore previous login** undoes a typo without revealing the saved password. If Chrome may have cached a different account, fully quit and restart Chrome first.
- Clear the field or choose **New proxy** to start a draft. Neither clearing the field nor turning off the switch deletes anything. The copy button copies only the active host.
- **Forget saved data** asks for confirmation for a single profile. With multiple profiles, choose **Delete current** or **Delete all**. Either action switches off the proxy. Remaining profiles are not connected automatically.
- **Configured** means Chrome applied the settings. **On** follows a non-cached, non-local top-level HTTP(S) navigation with a 2xx or 3xx response. It is not a test of your public IP. Two explicit proxy connection or certificate failures show **Problem**; a later successful navigation clears the warning. A tunnel or website error alone does not trigger it. The toolbar switch shows whether the route is enabled.
- During the first 25 seconds after switching, before a qualifying network response, an explicit proxy failure or repeated login rejection can restore the last working proxy. The timer lives in the worker. The last verified endpoint stays available across immediate retries until another server succeeds, the login changes on that endpoint, the proxy turns off or the extension restarts. Reload the failed page. No probe requests are sent.
- Chrome may reuse cached proxy credentials. Fully quit and reopen Chrome before changing accounts on the same server, including after **Forget saved data**. An extension reload does not clear Chrome's login cache. Known conflicts are blocked, but credentials cached before installation may be undetectable. Correct a first failed login immediately when all attempts are known to have been rejected.

## What the extension does not do

- Is not a VPN, system proxy or kill switch. Local bypasses, Incognito settings, disabling the extension and other controllers can affect routing. Turning it off restores Chrome's underlying settings, which may include another proxy.
- Does not provide proxy servers
- Does not provide network infrastructure
- Does not collect browsing history
- Does not collect visited URLs
- Does not collect traffic content
- Does not collect the user's IP address
- Does not send user data to the developer
- Does not include analytics, tracking, or remote configuration
- Does not load remote scripts or remote code

## Permissions explained

| Permission               | Why it is required                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `proxy`                  | Apply and clear the user's proxy configuration in Chrome                                                             |
| `storage`                | Save proxy settings and local preferences on the device                                                              |
| `webRequest`             | Handle proxy login and detect connection problems on top-level navigations                                           |
| `webRequestAuthProvider` | Provide username and password to the configured proxy when Chrome requests proxy authentication                      |
| `<all_urls>`             | Required by Chrome so proxy authentication callbacks can be handled for requests routed through the configured proxy |

These permissions are not used to collect browsing history or transmit user data to the developer.

## Privacy model

- No data collection by the developer
- No analytics
- No third-party sharing
- No remote code
- The extension supplies credentials only to the configured proxy
- Applied addresses and credentials are stored in `chrome.storage.local` until replaced or deleted
- The user can remove one or all saved profiles with **Forget saved data**

See [PRIVACY.md](PRIVACY.md).

## User responsibility

The user confirms that they:

- provide their own proxy details
- are responsible for complying with applicable laws
- are responsible for complying with website terms of service
- are responsible for complying with their proxy provider's terms
- use the extension only to configure Chrome networking settings locally

## Security model

- Since 4.4.0, switching on saves the address and credentials without encryption. Updates keep existing 4.x profiles. An unchanged saved login still works after reloading the extension. Session-only credentials from 4.3.1–4.3.2 expire on upgrade. If prompted, restart Chrome before re-entering them. An enabled route stays configured.
- A direct upgrade from 3.x imports valid HTTP/HTTPS profiles with their own saved passwords. For repeated endpoints the active entry wins, then the selected entry. An invalid active profile never activates a different server.
- An HTTP proxy connection is not encrypted. Prefer an HTTPS proxy if your provider supports it.
- Pasted credentials are visible during entry and connection. Reopening the popup or selecting a saved profile masks the password or standalone token. Use the eye to reveal or hide it.
- Do not use the extension on shared or untrusted Chrome profiles where other people can open the popup
- The extension checks Chrome's proxy settings, the challenge type, host and port before supplying credentials. It does not answer website login prompts.
- Salted login fingerprints stay in session memory. **Forget saved data** removes them. A local hash of each authentication endpoint survives extension reloads to prevent cached-login conflicts until the next browser startup.
- If another extension or a policy takes over Chrome's proxy settings, the proxy turns off and credentials are no
  longer sent
- For authenticated proxies, Incognito tabs require enabling **Allow in Incognito** on `chrome://extensions`; otherwise the proxy applies to regular windows only (`regular_only`)
- The extension makes no network requests of its own

## Build instructions

### Local development

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select this folder

### Production ZIP

```bash
./scripts/build.sh
```

This creates `dist/proxy-switcher.zip` with runtime files, documentation and licenses. Extract it into a new directory before loading it unpacked.

## How to test locally

1. Load the extension unpacked or from the ZIP
2. Accept the disclaimer
3. Paste a proxy string (for example `http://user:pass@host:port` or `host:port:user:pass`)
4. Flip the toggle on, open any website and check your IP
5. Try the `Alt+Shift+P` shortcut to toggle the proxy without opening the popup
6. Flip the toggle off and confirm the normal connection is back
7. Use [TEST_CHECKLIST.md](TEST_CHECKLIST.md) for full manual verification

### Automated checks

Use Node.js 24 or later. Run `npm ci`, `npm run lint`, `npm run format`, `npm test`, `npm run test:coverage` and `./scripts/build.sh`.

For a separate local integration run, use `npm run test:browser` **after building**. This optional test needs Playwright available to Node (set `NODE_PATH` to an existing external `node_modules` if needed), its Chromium binary or `CHROME_PATH` pointing to Chrome for Testing, OpenSSL with `-addext`, `unzip`, and IPv4/IPv6 loopback on macOS or Linux. It uses a temporary browser profile, generated credentials and a temporary certificate. It tests the extracted ZIP against local servers, including HTTP and HTTPS traffic during switches. No browser tooling ships in the ZIP.

## Files

- `manifest.json` — extension metadata, permissions, CSP
- `shared.js` — parsing and proxy configuration helpers
- `background.js` — applies the proxy, answers proxy logins, restores the proxy after a restart
- `popup.html`, `popup.css`, `popup.js`, `_locales/` — extension UI and translations
- `PRIVACY.md` — privacy policy
- `STORE_LISTING.md` — Chrome Web Store listing draft
- `TEST_CHECKLIST.md` — manual test checklist
- `scripts/build.sh` — ZIP build script

## License

[MIT](LICENSE)

Popup icons adapted from [Lucide](icons/LICENSE-lucide.txt).
