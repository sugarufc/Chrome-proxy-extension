# Chrome Web Store Listing

[Open all 12 localized listings](STORE_LOCALIZATIONS.md) · [English](STORE_LOCALIZATIONS.md#en) · [Русский](STORE_LOCALIZATIONS.md#ru)

Draft for version 4.4.1 of the [existing store item](https://chromewebstore.google.com/detail/proxy-switcher/mjcbfggiiolljhafinffnemnnobebpcc). Update all descriptions, the storage justification and the published policy together before submission.

## Positioning

For people who already have a proxy address: paste one line, then turn the proxy on or off in Chrome. Other apps keep their settings. The title keeps the recognizable name and identifies HTTP and HTTPS. The summary answers the next question: will the address work with a username and password?

## Competitor review

Public Chrome Web Store listings, reviewed 2026-12-22. These are advertised capabilities, not independent performance tests or search rankings.

| Comparable item                                                                                                                          | What its listing emphasizes                        | Decision for this listing                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [Proxy Switcher](https://chromewebstore.google.com/detail/proxy-switcher/iejkjpdckomcjdhmkemlfdapjodcpgih?hl=en-GB)                      | Same base name, multiple toolbar modes and PAC     | Keep the name but add the supported protocols so users can distinguish the two.            |
| [Proxy Switcher and Manager](https://chromewebstore.google.com/detail/proxy-switcher-and-manage/onnfghpihccifgojkpnnncpagjcdbjod?hl=en)  | Profiles, multiple modes and troubleshooting       | Avoid “manager”: this version takes one address at a time.                                 |
| [Proxy SwitchyOmega 3 (ZeroOmega)](https://chromewebstore.google.com/detail/proxy-switchyomega-3-zero/pfnededegaaopdmhkdmcofjmoldfiped)  | Multiple proxies and settings sync                 | Describe local profile switching without implying cloud sync.                              |
| [Proxy Helper](https://chromewebstore.google.com/detail/proxy-helper/mnloefcpaepkpmhaoipjkpikbnkmbnic?hl=en)                             | Chrome-specific settings, authentication and rules | Explain that system settings stay unchanged, without implying per-site routing.            |
| [Oxylabs Proxy Extension](https://chromewebstore.google.com/detail/oxylabs-proxy-extension/infajoaodhhdogakhloedbppcbeajhoo)             | One-click connection with multiple providers       | Pair the toggle with a concrete setup example. Mention that users supply their own server. |
| [Auth Proxy - Quick Proxy Switcher](https://chromewebstore.google.com/detail/auth-proxy-quick-proxy-sw/bbdfmfeihaojkfpccdokgjkaifkhflei) | Login support, proxy lists and IP detection        | Make optional authentication visible in the short description. Do not promise IP checks.   |
| [Simple Proxy Switcher](https://chromewebstore.google.com/detail/simple-proxy-switcher/laachonhdpgpkjkppmjebihlklbeekhm)                 | Import, export and filtering                       | Show the two common login formats that can be pasted directly, without a file.             |
| [Detour](https://chromewebstore.google.com/detail/detour/ajfhkoilhlahkkbmnbcfoolbfhpfdpjp)                                               | Profiles and connection tests                      | Explain how page loads update status without separate test requests.                       |

## Search intent

Prioritize people who need to turn an existing proxy on or off. Next, cover the protocol, Chrome-only configuration and login requirements. The table contains **editorial search phrases**, selected by relevance to the product and competitor wording. These are not measured search volumes, exact-match targets or a field to paste into the store.

| Locale                                | Main query           | Supporting phrases                                                                                  |
| ------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------- |
| [en](STORE_LOCALIZATIONS.md#en)       | proxy switcher       | HTTP proxy · HTTPS proxy · Chrome proxy settings · proxy with username and password                 |
| [ru](STORE_LOCALIZATIONS.md#ru)       | переключатель прокси | HTTP-прокси · HTTPS-прокси · настроить прокси в Chrome · прокси с логином и паролем                 |
| [de](STORE_LOCALIZATIONS.md#de)       | Proxy wechseln       | HTTP-Proxy · HTTPS-Proxy · Proxy in Chrome einrichten · Proxy mit Benutzername und Passwort         |
| [es](STORE_LOCALIZATIONS.md#es)       | cambiar de proxy     | proxy HTTP · proxy HTTPS · configurar un proxy en Chrome · proxy con usuario y contraseña           |
| [fr](STORE_LOCALIZATIONS.md#fr)       | changer de proxy     | proxy HTTP · proxy HTTPS · configurer un proxy dans Chrome · proxy avec identifiant et mot de passe |
| [pt_BR](STORE_LOCALIZATIONS.md#pt_br) | trocar de proxy      | proxy HTTP · proxy HTTPS · configurar proxy no Chrome · proxy com usuário e senha                   |
| [tr](STORE_LOCALIZATIONS.md#tr)       | proxy değiştirme     | HTTP proxy · HTTPS proxy · Chrome proxy ayarları · kullanıcı adı ve şifre ile proxy bağlantısı      |
| [id](STORE_LOCALIZATIONS.md#id)       | ganti proxy          | proxy HTTP · proxy HTTPS · pengaturan proxy Chrome · proxy dengan nama pengguna dan sandi           |
| [vi](STORE_LOCALIZATIONS.md#vi)       | chuyển đổi proxy     | proxy HTTP · proxy HTTPS · cài đặt proxy cho Chrome · proxy có tên người dùng và mật khẩu           |
| [ja](STORE_LOCALIZATIONS.md#ja)       | プロキシ切り替え     | HTTPプロキシ · HTTPSプロキシ · Chrome プロキシ設定 · ユーザー名とパスワードによるプロキシ認証       |
| [ko](STORE_LOCALIZATIONS.md#ko)       | 프록시 전환          | HTTP 프록시 · HTTPS 프록시 · Chrome 프록시 설정 · 아이디와 비밀번호로 프록시 인증                   |
| [zh_CN](STORE_LOCALIZATIONS.md#zh_cn) | 代理切换             | HTTP 代理 · HTTPS 代理 · Chrome 代理设置 · 用户名密码认证                                           |

Exclude queries for free servers, VPNs, unblocking, anonymity, SOCKS and rotation. They describe a different product. Do not insert competitor names or lists of keywords into the public copy. Google considers listing metadata in [store search](https://developer.chrome.com/docs/webstore/discovery/) and prohibits [keyword spam](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements). Neither position nor traffic is guaranteed.

## Updating the listing

1. **Package:** keep each title and summary in sync with `extName.message` and `extDescription.message` in the matching `_locales/<locale>/messages.json`. Leave the other messages intact. [Chrome's manifest limits](https://developer.chrome.com/docs/extensions/reference/manifest) are 75 and 132 characters respectively. The popup keeps the short brand name.
2. **Before upload:** verify localized metadata with `tests/manifest.test.js`. [Increment the package version](https://developer.chrome.com/docs/webstore/update) beyond the uploaded version, run the project checks, build and test the ZIP. A dashboard text edit cannot change the manifest fields.
3. **Dashboard:** verify the existing item ID and package, then select each language in [Store listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing). Use only that locale’s detailed description block, as plain text. Review line breaks and bullets, and check that all locales describe the same features. The [listing guide](https://developer.chrome.com/docs/webstore/best-listing) recommends a short overview followed by key features.
4. **Review:** check the draft with the owner before submitting. Leave distribution, permissions and privacy disclosures unchanged unless a separate review calls for changes.

## Single purpose

Configure Chrome to use a user-provided HTTP or HTTPS proxy.

## Category

Tools

## Permissions justification

### proxy

Required to apply and clear the user's proxy configuration in Chrome.

### storage

Required to switch between local profiles and restore the active connection across browser restarts. Applying a proxy automatically saves its address and credentials without encryption on the device. A login edit keeps one previous login until successful navigation, undo or deletion. Users can delete the current profile or all profiles. Status, the last verified endpoint, disclaimer acceptance and cache protection markers are also stored locally.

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
- proxy usernames and passwords (automatically persisted locally without encryption for applied profiles)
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

Use these [Chrome Web Store images](https://developer.chrome.com/docs/webstore/images) for 4.4.1. Upload the five English screenshots in order. The two text-free promotional tiles go in their own slots, not in the screenshot gallery. These files are separate from the extension ZIP.

| Store slot         | File                                                          | Size     | What it shows                                               |
| ------------------ | ------------------------------------------------------------- | -------- | ----------------------------------------------------------- |
| Screenshot #1      | [Connected](store-assets/screenshot-1-connected-1280x800.png) | 1280×800 | Active HTTPS proxy, saved profile selector and masked login |
| Screenshot #2      | [Setup](store-assets/screenshot-2-setup-1280x800.png)         | 1280×800 | Single-line input and automatic storage notice              |
| Screenshot #3      | [Switch](store-assets/screenshot-3-switch-1280x800.png)       | 1280×800 | Switching to a new proxy in dark mode                       |
| Screenshot #4      | [Profiles](store-assets/screenshot-4-profiles-1280x800.png)   | 1280×800 | Delete the selected profile or all profiles                 |
| Screenshot #5      | [First run](store-assets/screenshot-5-first-run-1280x800.png) | 1280×800 | First-use disclosure and acknowledgement                    |
| Small promo tile   | [Small](store-assets/promo-small-440x280.png)                 | 440×280  | Switch and globe                                            |
| Marquee promo tile | [Marquee](store-assets/promo-marquee-1400x560.png)            | 1400×560 | Wide switch and globe                                       |

The popup captures use the packaged extension in an isolated Chrome profile. All `.test` endpoints are local fixtures. The visible `user:pass` example is illustrative. Map outlines: [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) (public domain).

## Prohibited marketing phrases

Do not use wording that suggests hidden identity, restriction evasion, or access to blocked services.

## Approved positioning sentence

Chrome proxy switcher for user-provided HTTP/HTTPS proxies.
