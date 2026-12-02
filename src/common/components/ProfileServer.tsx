import { type FormEvent, useEffect, useState } from "react";

import type { DashboardTask, Profile, ProfileCommand, ProfileResponse } from "../profiles";

export async function request(command: ProfileCommand): Promise<DashboardTask[]> {
  const response: ProfileResponse = await browser.runtime.sendMessage({
    channel: "nas-plus",
    command,
  });
  if ("error" in response) throw new Error(response.error);
  return response.tasks;
}

export function describe(error: unknown) {
  return error instanceof Error ? error.message : "The request failed.";
}

export function ProfileServer({
  profile,
  remove,
  allowReconnect = !!remove,
  compact = false,
}: {
  profile: Pick<Profile, "id" | "name" | "provider"> & { username?: string };
  remove?: () => Promise<void>;
  allowReconnect?: boolean;
  compact?: boolean;
}) {
  const [tasks, setTasks] = useState<DashboardTask[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [confirm, setConfirm] = useState("");
  const [loaded, setLoaded] = useState(false);

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch (reason) {
      setError(describe(reason));
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    try {
      setTasks(await request({ profile: profile.id, action: "list" }));
      setLoaded(true);
    } catch (reason) {
      setLoaded(false);
      setTasks([]);
      throw reason;
    }
  }

  useEffect(() => {
    let mounted = true;
    void request({ profile: profile.id, action: "list" }).then(
      (tasks) => {
        if (!mounted) return;
        setTasks(tasks);
        setLoaded(true);
        setBusy(false);
      },
      (reason) => {
        if (!mounted) return;
        setError(describe(reason));
        setBusy(false);
      },
    );
    return () => {
      mounted = false;
    };
  }, [profile.id]);

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const secret = String(data.get("secret") ?? "");
    const otp = String(data.get("otp") ?? "").trim() || undefined;
    form.reset();
    void run(async () => {
      setLoaded(false);
      setTasks([]);
      const tasks = await request({
        profile: profile.id,
        action: "connect",
        secret,
        otp,
        rememberDevice: data.has("rememberDevice"),
      });
      setTasks(tasks);
      setLoaded(true);
    });
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const url = String(new FormData(form).get("link")).trim();
    void run(async () => {
      await request({ profile: profile.id, action: "add", url });
      form.reset();
      await refresh();
    });
  }

  const addForm = (
    <form onSubmit={add} className="controls">
      <label className="grow">
        Download link
        <input
          name="link"
          type="url"
          required
          placeholder={
            profile.provider === "qbittorrent" ? "magnet:… or https://…/file.torrent" : "https://…"
          }
        />
      </label>
      <button disabled={busy || !loaded}>Add download</button>
    </form>
  );

  return (
    <section className={compact ? "panel profile-panel-compact" : "panel"}>
      <header>
        <div>
          <small>
            {profile.provider === "synology" ? "Synology Download Station" : "qBittorrent"}
          </small>
          <h2>{profile.name}</h2>
        </div>
        <button type="button" disabled={busy} onClick={() => void run(refresh)}>
          Refresh
        </button>
      </header>
      {allowReconnect && (
        <details open={!loaded || undefined}>
          <summary>Session credentials</summary>
          <form onSubmit={connect} className="controls" autoComplete="off">
            <label>
              {profile.provider === "synology" || profile.username ? "Password" : "API key"}
              <input type="password" name="secret" required autoComplete="off" />
            </label>
            {profile.provider === "synology" && (
              <>
                <label>
                  Verification code
                  <input
                    name="otp"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    autoComplete="one-time-code"
                  />
                </label>
                <label className="check">
                  <input type="checkbox" name="rememberDevice" defaultChecked /> Trust device for
                  this browser session
                </label>
              </>
            )}
            <button disabled={busy}>Connect</button>
          </form>
        </details>
      )}
      {compact ? (
        <details>
          <summary>Add download</summary>
          {addForm}
        </details>
      ) : (
        addForm
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {busy && <p role="status">Working…</p>}
      {loaded && tasks.length === 0 && <p>No downloads.</p>}
      {!!tasks.length && (
        <ul className="tasks">
          {tasks.map((task) => (
            <li key={task.id}>
              <div className="grow">
                <strong>{task.title}</strong>
                <div className="progress">
                  <progress
                    max={1}
                    value={Math.max(0, Math.min(1, task.progress))}
                    aria-label={task.title}
                  />{" "}
                  <small>{task.status}</small>
                </div>
              </div>
              <div className="controls">
                {(["stop", "start", "delete"] as const).map((action) => (
                  <button
                    key={action}
                    disabled={busy}
                    onClick={() => {
                      if (action === "delete" && confirm !== task.id) {
                        setConfirm(task.id);
                        return;
                      }
                      setConfirm("");
                      void run(async () => {
                        await request({ profile: profile.id, action, task: task.id });
                        await refresh();
                      });
                    }}
                  >
                    {action === "stop"
                      ? "Pause"
                      : action === "start"
                        ? "Resume"
                        : confirm === task.id
                          ? "Confirm removal"
                          : "Remove"}
                  </button>
                ))}
                {confirm === task.id && <button onClick={() => setConfirm("")}>Cancel</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {remove && (
        <footer>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (confirm !== "profile") setConfirm("profile");
              else void run(remove);
            }}
          >
            {confirm === "profile" ? "Confirm profile removal" : "Remove profile"}
          </button>
          {confirm === "profile" && (
            <button type="button" onClick={() => setConfirm("")}>
              Cancel
            </button>
          )}
        </footer>
      )}
    </section>
  );
}
