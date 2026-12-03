# Manual Test Checklist

Use this checklist before submitting to the Chrome Web Store.

## First run

- [ ] Load unpacked extension or install from ZIP
- [ ] The disclaimer appears and the header switch is hidden until it is accepted

## Proxy input

- [ ] `scheme://user:pass@host:port`, `user:pass@host:port`, `host:port` and `host:port:user:pass` all work
- [ ] Passwords containing `@`, `:`, `/`, `?`, `#` or `%` work in both `scheme://user:pass@host:port` and `host:port:user:pass`
- [ ] Invalid input keeps any already-active proxy running, shows a clear error, and preserves the draft
- [ ] Enter in the input field turns the proxy on, and **Switch** updates an active proxy in one click
- [ ] The inline **×** button clears the field without auto-refilling the old proxy

## Connection

- [ ] HTTP proxy without auth connects; websites load through it (check your IP)
- [ ] HTTP proxy with auth connects
- [ ] HTTPS proxy with auth connects
- [ ] An IPv6 proxy in brackets (`http://[2001:db8::1]:3128`) connects, if one is available
- [ ] SOCKS5 input is rejected
- [ ] Wrong password: the proxy turns off by itself, the icon shows `!` and the popup says why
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
- [ ] No credentials in the console

## Packaging

- [ ] `./scripts/build.sh` creates `dist/proxy-switcher.zip` with only runtime files and `LICENSE`
- [ ] No remote scripts and no network requests from extension code
