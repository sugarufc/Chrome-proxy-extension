# Manual Test Checklist

Use this checklist before submitting to the Chrome Web Store.

## First run

- [ ] Extract the ZIP and use Load unpacked on the extracted directory. Check for service worker errors.
- [ ] The disclaimer appears and the header switch is hidden until it is accepted

## Proxy input

- [ ] Pasted credentials remain visible through blur and connect. The eye hides or reveals them. Reopening the popup masks passwords and standalone tokens.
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
- [ ] A login rejected repeatedly stops retries and shows an error without clearing the route. Correct it after a single failed request and again after six simultaneous rejections.
- [ ] New routes start as Configured. A non-local, uncached 2xx or 3xx navigation changes that to On. Two explicit proxy failures outside recovery show Problem, and a successful navigation clears it.
- [ ] Switch rapidly from working A to unavailable B and C. A failed navigation on C must restore A, not B.
- [ ] After a successful login, replacing credentials on that server is blocked. Fully quit Chrome before switching accounts.
- [ ] Reload the extension with a working saved login. The same login still works, a different account is blocked and no stale error appears.
- [ ] After a browser restart with the proxy off, enter the wrong password for a saved profile. Restore the previous login, verify it is masked and load a page. A successful edit or profile deletion must remove the backup.
- [ ] Switch to an unreachable server and load a new non-local page within 25 s. A proxy connection failure restores the old server. The notice clears after opening the popup.
- [ ] Immediately retry the dead server without reloading the working page. It must fall back again. After another server succeeds, that server becomes the fallback.
- [ ] Repeat with rejected credentials on a different server. A cached or localhost page must not end recovery. A tunnel error on its own must not switch servers.
- [ ] After a successful network navigation or 25 s, a later site failure does not roll back the proxy.
- [ ] With **Allow in Incognito** disabled, an authenticated proxy shows the Incognito notice and does not trigger auth prompts in Incognito windows
- [ ] `localhost` and `127.0.0.1` are opened directly, without the proxy
- [ ] A website's own login prompt never receives the proxy credentials
- [ ] Another proxy extension taking over (enable it while connected): the proxy turns off and the popup says why

## Shortcut, icon and restart

- [ ] `Alt+Shift+P` turns the proxy on, and off again (or opens the popup if no proxy is saved)
- [ ] The toolbar icon clearly distinguishes gray off vs color+green-badge on states, including after the shortcut
- [ ] After restart, an enabled open proxy or one with a saved login reconnects automatically.
- [ ] On upgrade from a 4.3.1/4.3.2 session-only login, the route stays configured and the shortcut can turn it off. A previous cache marker requires a full Chrome restart before re-entry. Re-entering the login saves it across restarts.
- [ ] After a browser restart with the proxy off, it stays off
- [ ] Updating from 3.x keeps all compatible endpoints with their own credentials and prefers the active proxy. An invalid active profile must not turn on another server.

## Data

- [ ] Pasting alone does not save. Connecting saves the login automatically without a checkbox. HTTP credentials show a transport warning; HTTPS credentials do not.
- [ ] Apply two addresses, switch between them while on, then while off. Only an enabled route switches immediately. Reopening retains the selection. The shortcut uses that selection.
- [ ] Same host on two ports: distinguish the addresses without exposing either login in the selector. Reapplying one endpoint must not duplicate it.
- [ ] A saved proxy imported from 4.x keeps its credentials. Removing the current profile disconnects and leaves the other one available but off. Cancel does not change anything.
- [ ] Delete all profiles, reopen Chrome and check that none are restored. Confirm only the active credentials were ever used during profile switching.
- [ ] **Forget saved data** (two clicks) removes the saved proxy and password without forcing the disclaimer again
- [ ] After Forget, no login fingerprints remain in session storage. Only disclaimer acceptance and hashed server markers remain. Reuse is blocked even after clicking Reload in chrome://extensions, until a full browser restart.
- [ ] No credentials in the console

## Packaging

- [ ] `npm run lint`, `npm run format`, `npm test` and `npm run test:coverage` pass, including the concurrent auth and queued toggle tests
- [ ] `./scripts/build.sh` creates `dist/proxy-switcher.zip` with runtime files, translations, documentation and licenses only
- [ ] Run `npm run test:browser` on the ZIP with the optional prerequisites in README.md. Both load batches must report zero direct test requests and zero failures.
- [ ] No remote scripts and no network requests from extension code
