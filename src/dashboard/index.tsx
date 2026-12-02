import "./style.css";
import { type FormEvent, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { ProfileServer, describe, request } from "../common/components/ProfileServer";
import {
  LEGACY_PROFILE,
  type Profile,
  type ProfilePreferences,
  type ProfileSetupRequest,
  type ProfileSetupResponse,
  type VerifiedConnection,
  getPreferences,
  profileAddress,
} from "../common/profiles";
import { PersistentState } from "../common/state";

const legacy = {
  id: LEGACY_PROFILE,
  name: "Original Synology connection",
  provider: "synology",
} as const;
const legacyLink =
  document
    .querySelector<HTMLTemplateElement>("#legacy-link")
    ?.content.querySelector("a")
    ?.getAttribute("href") ?? "./settings.html";

async function requestSetup(command: ProfileSetupRequest) {
  const result: ProfileSetupResponse = await browser.runtime.sendMessage({
    channel: "nas-plus-setup",
    command,
  });
  if ("error" in result) throw new Error(result.error);
  return result;
}

function Dashboard() {
  const [preferences, setPreferences] = useState<ProfilePreferences>();
  const [legacyExists, setLegacyExists] = useState(false);
  const [provider, setProvider] = useState<Profile["provider"]>("synology");
  const [qbitPassword, setQbitPassword] = useState(false);
  const [protocol, setProtocol] = useState<"http" | "https">("https");
  const [tested, setTested] = useState<{ snapshot: string; result: VerifiedConnection }>();
  const [connectionError, setConnectionError] = useState("");
  const [pending, setPending] = useState<"test" | "save">();
  const needsUsername = provider === "synology" || qbitPassword;
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reconnected, setReconnected] = useState<{ id: string; version: string }>();

  useEffect(() => {
    void getPreferences().then(setPreferences, (reason) => setError(describe(reason)));
    void PersistentState.get().then(
      (state) => setLegacyExists(Boolean(state?.settings.connection.identifiers?.hostname)),
      () => {},
    );
  }, []);

  async function save(next: ProfilePreferences) {
    setSaving(true);
    setError("");
    try {
      await browser.storage.local.set({ plusPreferences: next });
      setPreferences(next);
      return true;
    } catch (reason) {
      setError(describe(reason));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function addProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preferences || pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const action =
      (event.nativeEvent as SubmitEvent).submitter?.id === "save-profile" ? "save" : "test";
    const snapshot = JSON.stringify(Array.from(data.entries()));
    setSaving(true);
    setPending(action);
    setConnectionError("");
    try {
      const profile: Profile = {
        id: crypto.randomUUID(),
        name: String(data.get("name")).trim(),
        url: profileAddress(String(data.get("host")), String(data.get("port")).trim(), protocol),
        provider,
        username: needsUsername ? String(data.get("username")).trim() : "",
      };
      if (!profile.name || (needsUsername && !profile.username))
        throw new Error("Enter a profile name and the required username.");
      if (provider === "qbittorrent" && profile.username.includes(":"))
        throw new Error("A qBittorrent username cannot contain a colon.");

      const secret = String(data.get("secret") ?? "");
      if (action === "test") {
        setTested(undefined);
        const result = await requestSetup({
          action,
          draft: profile,
          login: {
            secret,
            otp: String(data.get("otp") ?? "").trim() || undefined,
            rememberDevice: data.has("rememberDevice"),
          },
        });
        if ("verified" in result) setTested({ snapshot, result: result.verified });
      } else {
        if (!tested || snapshot !== tested.snapshot) {
          setTested(undefined);
          throw new Error("Test this connection before saving.");
        }
        const result = await requestSetup({
          action,
          draft: profile,
          secret,
          verified: tested.result,
        });
        if ("preferences" in result) {
          setReconnected({ id: result.profileId, version: crypto.randomUUID() });
          setPreferences(result.preferences);
          setTested(undefined);
          form.reset();
        }
      }
    } catch (reason) {
      setConnectionError(describe(reason));
    } finally {
      setSaving(false);
      setPending(undefined);
    }
  }

  return (
    <main>
      <header className="masthead">
        <h1>NAS Download Manager Plus</h1>
        <a href={legacyLink}>Original Synology settings</a>
      </header>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {preferences && (
        <>
          <section className="panel">
            <h2>Routing and appearance</h2>
            <div className="controls">
              {(["torrentTarget", "otherTarget"] as const).map((target) => (
                <label key={target}>
                  {target === "torrentTarget"
                    ? "Magnet and .torrent links"
                    : "Other download links"}
                  <select
                    disabled={saving}
                    value={preferences[target]}
                    onChange={(event) =>
                      void save({ ...preferences, [target]: event.target.value })
                    }
                  >
                    <option value="">Original Synology connection</option>
                    {preferences.profiles
                      .filter((p) => target === "torrentTarget" || p.provider === "synology")
                      .map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
              ))}
              <label>
                Theme
                <select
                  disabled={saving}
                  value={preferences.theme}
                  onChange={(event) => {
                    const theme = event.target.value as ProfilePreferences["theme"];
                    void save({ ...preferences, theme });
                  }}
                >
                  <option value="auto">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>
            </div>
          </section>
          <section className="panel">
            <h2>Add server</h2>
            <form
              className="connection-form"
              autoComplete="off"
              onSubmit={(event) => void addProfile(event)}
              onChange={() => {
                setTested(undefined);
                setConnectionError("");
              }}
            >
              <fieldset className="connection-form" disabled={!!pending}>
                <label>
                  Provider
                  <select
                    name="provider"
                    value={provider}
                    onChange={(event) => setProvider(event.target.value as Profile["provider"])}
                  >
                    <option value="synology">Synology Download Station</option>
                    <option value="qbittorrent">qBittorrent</option>
                  </select>
                </label>
                <label>
                  Name
                  <input name="name" required maxLength={64} />
                </label>
                <div className="controls">
                  <label>
                    Protocol
                    <select
                      name="protocol"
                      value={protocol}
                      onChange={(event) =>
                        setProtocol(event.target.value === "http" ? "http" : "https")
                      }
                    >
                      <option value="https">HTTPS</option>
                      <option value="http">HTTP</option>
                    </select>
                  </label>
                  <label className="grow">
                    Host
                    <input name="host" required placeholder="nas.example.com" />
                  </label>
                  <label>
                    Port
                    <input
                      name="port"
                      inputMode="numeric"
                      placeholder={protocol === "http" ? "80" : "443"}
                    />
                  </label>
                </div>
                {provider === "qbittorrent" && (
                  <label>
                    Authentication
                    <select
                      name="authentication"
                      value={qbitPassword ? "password" : "key"}
                      onChange={(event) => setQbitPassword(event.target.value === "password")}
                    >
                      <option value="key">API key</option>
                      <option value="password">Username and password</option>
                    </select>
                  </label>
                )}
                {needsUsername && (
                  <label>
                    Username
                    <input name="username" required />
                  </label>
                )}
                <label>
                  {needsUsername ? "Password" : "API key"}
                  <input name="secret" type="password" autoComplete="off" required />
                </label>
                {provider === "synology" && (
                  <>
                    <label>
                      2FA code
                      <input
                        name="otp"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        autoComplete="one-time-code"
                        placeholder="Only if required"
                      />
                    </label>
                    <label className="check">
                      <input type="checkbox" name="rememberDevice" defaultChecked />
                      Trust this device for the browser session
                    </label>
                  </>
                )}
                <p className="connection-note">Credentials are kept until the browser closes.</p>
                {protocol === "http" && (
                  <p className="connection-note">HTTP sends credentials without encryption.</p>
                )}
                {connectionError && (
                  <p role="alert" className="error">
                    {connectionError}
                  </p>
                )}
                {tested && <p role="status">Connection successful. You can save this profile.</p>}
                <div className="controls">
                  <button type="submit" disabled={saving}>
                    {pending === "test" ? "Testing…" : "Test connection"}
                  </button>
                  <button id="save-profile" type="submit" disabled={saving || !tested}>
                    {pending === "save" ? "Saving…" : "Save profile"}
                  </button>
                </div>
              </fieldset>
            </form>
          </section>
          {legacyExists && <ProfileServer profile={legacy} />}
          {preferences.profiles.map((profile) => (
            <ProfileServer
              key={reconnected?.id === profile.id ? reconnected.version : profile.id}
              profile={profile}
              remove={async () => {
                if (
                  await save({
                    ...preferences,
                    profiles: preferences.profiles.filter(({ id }) => id !== profile.id),
                    torrentTarget:
                      preferences.torrentTarget === profile.id ? "" : preferences.torrentTarget,
                    otherTarget:
                      preferences.otherTarget === profile.id ? "" : preferences.otherTarget,
                  })
                )
                  await request({ profile: profile.id, action: "forget" });
              }}
            />
          ))}
        </>
      )}
    </main>
  );
}

function App() {
  useEffect(() => {
    const applyTheme = () =>
      void getPreferences().then(
        ({ theme }) => {
          document.documentElement.dataset.theme = theme;
        },
        () => {},
      );
    applyTheme();
    browser.storage.local.onChanged.addListener(applyTheme);
    return () => browser.storage.local.onChanged.removeListener(applyTheme);
  }, []);
  return <Dashboard />;
}

createRoot(document.getElementById("root")!).render(<App />);
