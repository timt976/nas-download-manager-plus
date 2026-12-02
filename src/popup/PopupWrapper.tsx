import "./profile-popup.css";
import { useEffect, useState } from "react";

import { Login } from "../common/apis/messages";
import { ProfileServer } from "../common/components/ProfileServer";
import { useMemoDeep } from "../common/hooks/useMemoDeep";
import {
  LEGACY_PROFILE,
  type Profile,
  getPreferences,
  originalSynologyProfile,
} from "../common/profiles";
import {
  type BadgeDisplayType,
  type ConnectionSecrets,
  type Settings,
  type TaskSortType,
  type TaskState,
  type VisibleTaskSettings,
  getHostUrl,
} from "../common/state";

import { Popup } from "./Popup";
import { getClient } from "./popupClient";

interface Props {
  settings: Settings;
  tasks: TaskState;
  updateSettings: (settings: Settings) => Promise<void>;
}

export function PopupWrapper(props: Props) {
  const [profiles, setProfiles] = useState<Profile[]>();
  const [hidden, setHidden] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void Promise.all([getPreferences(), browser.storage.local.get("popupHiddenProfiles")]).then(
        ([preferences, stored]) => {
          if (!active) return;
          setProfiles(preferences.profiles);
          setHidden(Array.isArray(stored.popupHiddenProfiles) ? stored.popupHiddenProfiles : []);
        },
        () => {
          if (active) setProfiles([]);
        },
      );
    };
    refresh();
    const changed = (changes: Record<string, browser.storage.StorageChange>) => {
      if (changes.plusPreferences) refresh();
    };
    browser.storage.local.onChanged.addListener(changed);
    return () => {
      active = false;
      browser.storage.local.onChanged.removeListener(changed);
    };
  }, []);

  if (!profiles)
    return (
      <p className="profile-popup-loading" role="status">
        Loading servers…
      </p>
    );
  if (profiles.length === 0) return <OriginalPopup {...props} />;
  const identifiers = props.settings.connection.identifiers;
  const legacyAddress = identifiers && getHostUrl(identifiers);
  const legacyUrl = legacyAddress && URL.parse(legacyAddress)?.href.replace(/\/+$/, "");
  const showOriginal = Boolean(
    legacyUrl &&
    identifiers.username &&
    !profiles.some(
      (profile) =>
        profile.provider === "synology" &&
        profile.url === legacyUrl &&
        profile.username === identifiers.username,
    ),
  );
  const choices = showOriginal ? [originalSynologyProfile, ...profiles] : profiles;
  const visible = choices.filter(({ id }) => !hidden.includes(id));

  function toggle(id: string, checked: boolean) {
    const next = checked ? hidden.filter((value) => value !== id) : [...hidden, id];
    setHidden(next);
    void browser.storage.local.set({ popupHiddenProfiles: next }).catch(() => {});
  }

  return (
    <div className="profile-popup">
      <div className="profile-popup-selector">
        <details>
          <summary>
            Servers ({visible.length} of {choices.length})
          </summary>
          <fieldset aria-label="Servers to show">
            {choices.map(({ id, name, provider }) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(id)}
                  onChange={(event) => toggle(id, event.target.checked)}
                />
                <span>
                  {name} <small>{provider === "qbittorrent" ? "qBittorrent" : "Synology"}</small>
                </span>
              </label>
            ))}
          </fieldset>
        </details>
        <button onClick={() => void browser.runtime.openOptionsPage()}>Dashboard</button>
      </div>
      <div className="profile-popup-body">
        {visible.length === 0 && (
          <p className="profile-popup-loading">Select a server to show its downloads.</p>
        )}
        {visible.length === 1 && visible[0].id === LEGACY_PROFILE ? (
          <OriginalPopup {...props} />
        ) : (
          visible.map((profile) => (
            <ProfileServer
              key={profile.id}
              profile={profile}
              allowReconnect={profile.id !== LEGACY_PROFILE}
              compact={visible.length > 1}
            />
          ))
        )}
      </div>
    </div>
  );
}

function OriginalPopup(props: Props) {
  const connection = props.settings.connection;
  const client = useMemoDeep(() => getClient(connection), [connection]);

  return (
    <Popup
      tasks={props.tasks.tasks ?? []}
      taskFetchFailureReason={props.tasks.taskFetchFailureReason}
      tasksLastInitiatedFetchTimestamp={props.tasks.tasksLastInitiatedFetchTimestamp}
      tasksLastCompletedFetchTimestamp={props.tasks.tasksLastCompletedFetchTimestamp}
      visibleTasks={props.settings.visibleTasks}
      changeVisibleTasks={(visibleTasks: VisibleTaskSettings) => {
        props.updateSettings({ ...props.settings, visibleTasks });
      }}
      taskSort={props.settings.taskSortType}
      changeTaskSort={(taskSortType: TaskSortType) => {
        props.updateSettings({ ...props.settings, taskSortType });
      }}
      badgeDisplay={props.settings.badgeDisplayType}
      changeBadgeDisplay={(badgeDisplayType: BadgeDisplayType) => {
        props.updateSettings({ ...props.settings, badgeDisplayType });
      }}
      showInactiveTasks={props.settings.showInactiveTasks}
      changeShowInactiveTasks={(showInactiveTasks: boolean) => {
        props.updateSettings({ ...props.settings, showInactiveTasks });
      }}
      logIn={async (secrets: ConnectionSecrets) => {
        if (connection.rememberSecrets) {
          await props.updateSettings({ ...props.settings, connection: { ...connection, secrets } });
        }
        await Login.send(secrets);
      }}
      client={client}
    />
  );
}
