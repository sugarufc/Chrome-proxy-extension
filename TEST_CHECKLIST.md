# Manual Test Checklist

Use this checklist before submitting to the Chrome Web Store.

## First run

- [ ] Extract the ZIP and use Load unpacked on the extracted directory. Check for service worker errors.
- [ ] The disclaimer appears and the header switch is hidden until it is accepted

## Proxy input

- [ ] The eye reveals a masked password or standalone token. Reopening the popup hides it again.
- [ ] Replacing a masked value works. Pasting a mask or multiple lines cannot submit credentials.
- [ ] The copy button copies only the active host, even while drafting a different proxy.
- [ ] Check light and dark themes, long proxy names and localized errors at the 380 px popup width.
- [ ] Switching between authenticated and open proxies keeps the new proxy active after Chrome settings events settle.

- [ ] `scheme://user:pass@host:port`, `user:pass@host:port`, `host:port` and `host:port:user:pass` all work
- [ ] Special characters work in unambiguous strings. Ambiguous address suffixes are rejected. Verify an email username with `%40` in an explicit URL.
- [ ] Invalid input keeps any already-active proxy running, shows a clear error, and preserves the draft
- [ ] Enter in the input field turns the proxy on, and **Switch** updates an active proxy in one click
- [ ] The inline **×** button clears the field without auto-refilling the old proxy

## Connection

- [ ] HTTP proxy without auth connects; websites load through it (check your IP)
- [ ] HTTP proxy with auth connects
- [ ] HTTPS proxy with auth connects
- [ ] An IPv6 proxy in brackets (`http://[2001:db8::1]:3128`) connects, if one is available
- [ ] SOCKS5 input is rejected
- [ ] A first rejected password turns the proxy off, flags the icon and allows correction after a single failed request.
- [ ] After a successful login, replacing credentials on that server is blocked. Fully quit Chrome before switching accounts.
- [ ] Switch to an unreachable server and load a new non-local page within 25 s. A proxy connection failure restores the old server. The notice clears after opening the popup.
- [ ] Repeat with rejected credentials on a different server. A cached or localhost page must not end recovery. A tunnel error on its own must not switch servers.
- [ ] After a successful network navigation or 25 s, a later site failure does not roll back the proxy.
- [ ] With **Allow in Incognito** disabled, an authenticated proxy shows the Incognito notice and does not trigger auth prompts in Incognito windows
- [ ] `localhost` and `127.0.0.1` are opened directly, without the proxy
- [ ] A website's own login prompt never receives the proxy credentials
- [ ] Another proxy extension taking over (enable it while connected): the proxy turns off and the popup says why

## Shortcut, icon and restart

- [ ] `Alt+Shift+P` turns the proxy on, and off again (or opens the popup if no proxy is saved)
- [ ] The toolbar icon clearly distinguishes gray off vs color+green-badge on states, including after the shortcut
- [ ] After a browser restart with the proxy on, it reconnects without a sign-in dialog
- [ ] After a browser restart with the proxy off, it stays off
- [ ] Updating from 3.x keeps the proxy that was in use

## Data

- [ ] The proxy survives closing and reopening the popup
- [ ] **Forget saved data** (two clicks) removes the saved proxy and password without forcing the disclaimer again
- [ ] After Forget, no login fingerprints remain in session storage. Hashed server markers block reuse of cached credentials in this session.
- [ ] No credentials in the console

## Packaging

- [ ] `npm run lint`, `npm run format`, `npm test` and `npm run test:coverage` pass, including the concurrent auth and queued toggle tests
- [ ] `./scripts/build.sh` creates `dist/proxy-switcher.zip` with runtime files, translations, documentation and licenses only
- [ ] No remote scripts and no network requests from extension code
