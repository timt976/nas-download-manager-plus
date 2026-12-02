# NAS Download Manager Plus

A browser extension for Synology Download Station and qBittorrent. Open the toolbar popup and choose its settings button to open the dashboard. The dashboard links to the original Synology settings. The toolbar popup shows downloads from selected servers together. Open **Servers** and check or uncheck the profiles you want to see. Your selection is remembered.

## Install

Get the ZIP for your browser and its SHA-256 checksum from [GitHub Releases](https://github.com/timt976/nas-download-manager-plus/releases). Unzip it and choose **Load unpacked** in Chrome or Edge's developer-mode extensions page. In desktop Firefox, use **Load Temporary Add-on** in `about:debugging` and select the ZIP or the extracted manifest. The inherited minimum versions are Chromium 148 and Firefox 140. Plus has a distinct extension identity, so a separate installation needs its own settings.

## Connect and route downloads

1. Add a profile in the dashboard, then fill out the host, optional port and login fields in the same form. Use **Test connection**, then **Save profile** once the test passes. HTTPS is the default. HTTP is available and sends credentials without encryption. You can paste a full address, including a reverse-proxy path, into Host if it matches the selected protocol. Enter 5001 as the port if DSM uses its default HTTPS port. The certificate must be trusted by the browser.
2. For Synology, use a DSM account with Download Station access. When DSM requests MFA, submit the password and a current six-digit authenticator code. Selecting **Trust device for this browser session** allows the extension to use the resulting device token to recover from an expired session. If DSM rejects or revokes the token, reconnect with a fresh code.
3. For qBittorrent 5.2 or later, choose **Username and password** for the Web UI account, or **API key** if you generated one in **Preferences → WebUI → API Key**. Username/password authentication requires Web API 2.15.0 or later. Both methods work with either protocol. Keep the WebUI protections enabled.
4. Keep multiple profiles open in the same dashboard. Add links directly to a server, list tasks, pause, resume, or remove them. qBittorrent removal leaves files in place. Select separate routing targets for magnet/HTTP .torrent links and other download links. Routing applies to the existing right-click and enabled link capture flows. Original Synology advanced downloads that explicitly specify a destination, FTP credentials, or archive password use the original connection.
5. Select System, Light, or Dark for the dashboard.

New profiles keep labels and addresses in extension-local storage. Passwords, API keys, trusted-device tokens and cached authorization live in browser session storage and disappear on restart or extension reload. TOTP codes are used for login and discarded. New profiles reject redirects. The original Synology settings retain their upstream options, including user-selected password persistence and HTTP compatibility. Disable **Remember password** in those settings to keep original credentials session-only.

## QuickConnect

Synology documents Download Station access through the [QuickConnect Web Portal](https://kb.synology.com/en-us/WP/Synology_QuickConnect_White_Paper/4). The portal negotiates LAN, WAN and relay paths in the browser. The published DSM Login Web API describes requests to a known DSM endpoint. It does not specify a stable QuickConnect ID-to-API endpoint contract for this extension. Use a directly reachable HTTPS DSM URL over LAN, VPN or a reverse proxy. The extension does not submit credentials to the QuickConnect landing page, follow redirects, or attempt automatic relay resolution.

## Development and release

Use the Node major version from `.nvmrc`, then run `npm ci`. Run `npm run lint`, `npm run typecheck`, `npm test -- --runInBand`, and `npm run package`. Load `dist` in Chromium or `dist-firefox` in Firefox for a development install. GitHub Actions builds ZIP artifacts on `main` and pull requests. Pushing a tag matching the manifest and package version (for example `v1.0.1`) publishes a GitHub prerelease with browser-specific ZIPs and checksums after CI passes.

### DS918+ live acceptance checklist

Reported test system: DS918+, DSM 7.4.1-90080 Update 2, Download Station 4.1.2-5012 and qBittorrent 5.3.0-7. Confirm installed versions on the NAS before testing. Use a dedicated DSM account, a qBittorrent WebUI API key and HTTPS endpoints reachable from the test browser. Use authorized test downloads, such as a Linux distribution torrent and a small file served by a test endpoint.

- Add two profiles and verify each one lists only its own tasks. Repeat with two Synology accounts or servers if available.
- On Synology, try a password-only login for an account without MFA, then test missing, incorrect and correct TOTP for an MFA account. Confirm account lockout policy before testing bad codes.
- With trusted-device recovery enabled, expire the DSM session and refresh. Confirm that a fresh session is obtained without a code while the browser stays open. Revoke the trusted device, expire the session again and confirm the next login asks for a current code. Restart the browser and verify profiles remain but require credentials.
- Add HTTP and magnet test downloads in Download Station. Exercise pause, resume, removal and the original popup's destination selector. Check separate routing of magnetic and HTTP links using the browser right-click menu and optional magnet capture.
- On qBittorrent, verify API-key login and invalid-key feedback. Add a magnet and public .torrent link. Verify pause, resume and removal with files retained. Rotate the API key and reconnect.
- Verify dashboard at a narrow viewport, all themes, and browser restart behavior in Chrome and Firefox. Test a direct HTTPS URL from LAN and VPN. For optional QuickConnect research, compare the official DSM portal on LAN and off-network, recording redirects and whether a known final HTTPS URL exposes the DSM API. Keep credentials and final URLs out of shared logs.

## Attribution

Based on [NAS Download Manager v1.0.0](https://github.com/seansfkelley/nas-download-manager/tree/v1.0.0) by Sean Kelley and contributors. The tagged package declares MIT and the [upstream Firefox listing](https://addons.mozilla.org/en-US/firefox/addon/nas-download-manager/) identifies v1.0.0 as MIT. The tag does not contain a root license file. This repository includes the MIT terms and credits the upstream authors. Upstream commit history and icon sources are retained.

Font Awesome Free 5.0.13 is distributed under its accompanying [license](vendor/fontawesome-free-5.0.13/LICENSE.txt). NAS Download Manager Plus is independently maintained.
