The dashboard now tests credentials and access before enabling Save profile. Changes to the form require a fresh test. Synology sign-in can reuse the tested session when saving, so there is no second 2FA prompt.

HTTPS remains the default. Select HTTP when the Web UI is served over HTTP. HTTP sends credentials without encryption.
