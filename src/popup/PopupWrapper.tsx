import "./profile-popup.css";
import { useEffect, useState } from "react";

import { Login } from "../common/apis/messages";
import { ProfileServer } from "../common/components/ProfileServer";
import { useMemoDeep } from "../common/hooks/useMemoDeep";
import { LEGACY_PROFILE, type Profile, getPreferences } from "../common/profiles";
import type {
  BadgeDisplayType,
  ConnectionSecrets,
  Settings,
  TaskSortType,
  TaskState,
  VisibleTaskSettings,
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
  const [selected, setSelected] = useState<string>();

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void Promise.all([getPreferences(), browser.storage.local.get("popupProfile")]).then(
        ([preferences, stored]) => {
          if (!active) return;
          setProfiles(preferences.profiles);
          setSelected(stored.popupProfile);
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
  const profile = profiles.find(({ id }) => id === selected) ?? profiles[0];
  const activeId = selected === LEGACY_PROFILE ? LEGACY_PROFILE : profile.id;

  return (
    <div className="profile-popup">
      <div className="profile-popup-selector">
        <label>
          Server
          <select
            value={activeId}
            onChange={(event) => {
              const id = event.target.value;
              setSelected(id);
              void browser.storage.local.set({ popupProfile: id }).catch(() => {});
            }}
          >
            {profiles.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
            <option value={LEGACY_PROFILE}>Original Synology connection</option>
          </select>
        </label>
        {activeId !== LEGACY_PROFILE && (
          <button onClick={() => void browser.runtime.openOptionsPage()}>Dashboard</button>
        )}
      </div>
      <div className="profile-popup-body">
        {activeId === LEGACY_PROFILE ? (
          <OriginalPopup {...props} />
        ) : (
          <ProfileServer key={profile.id} profile={profile} allowReconnect />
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
