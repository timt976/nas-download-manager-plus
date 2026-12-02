import { ALL_DOWNLOADABLE_PROTOCOLS } from "../common/apis/protocols";
import { QBittorrentClient } from "../common/apis/qbittorrent";
import {
  ClientRequestResult,
  SessionName,
  SynologyClient,
  type SynologyLoginResult,
} from "../common/apis/synology";
import {
  LEGACY_PROFILE,
  type Profile,
  getPreferences,
  getProfileCredentials,
  isTorrentUrl,
  validateEndpoint,
} from "../common/profiles";

import { singleton } from "./clientSingleton";

export interface DashboardTask {
  id: string;
  title: string;
  status: string;
  progress: number;
}

export interface ConnectionInput {
  secret: string;
  otp?: string;
  rememberDevice?: boolean;
}

export interface VerifiedConnection {
  sid?: string;
  deviceToken?: string;
}

export type ProfileCommand =
  | { profile: string; action: "list" }
  | { profile: string; action: "forget" }
  | ({ profile: string; action: "connect" } & ConnectionInput)
  | { profile: string; action: "add"; url: string }
  | { profile: string; action: "stop" | "start" | "delete"; task: string };

export type ProfileResponse = { tasks: DashboardTask[] } | { error: string };
export type ProfileSetupRequest =
  | { action: "test"; draft: Profile; login: ConnectionInput }
  | { action: "save"; draft: Profile; secret: string; verified: VerifiedConnection };
export type ProfileSetupResponse =
  | { verified: VerifiedConnection }
  | { preferences: Awaited<ReturnType<typeof getPreferences>>; profileId: string }
  | { error: string };

const synologyClients = new Map<string, SynologyClient>();
const pendingRequests = new Map<string, Promise<unknown>>();

function schedule<T>(profile: string, operation: () => Promise<T>): Promise<T> {
  const previous = pendingRequests.get(profile) ?? Promise.resolve();
  const request = previous.then(operation, operation);
  pendingRequests.set(profile, request);
  return request.finally(() => {
    if (pendingRequests.get(profile) === request) pendingRequests.delete(profile);
  });
}

function requireSynologySuccess<T>(result: ClientRequestResult<T>): T {
  if (ClientRequestResult.isConnectionFailure(result)) {
    throw new Error(
      result.type === "missing-config"
        ? "Enter your Synology credentials."
        : "Could not connect to Synology. Check the address, certificate and network.",
    );
  }
  if (!result.success) {
    const { code } = result.error;
    if (result.meta.apiGroup === "Auth" && [403, 404, 406].includes(code)) {
      throw new Error("Synology requires a current verification code.");
    }
    throw new Error(`Synology returned error ${code}.`);
  }
  return result.data;
}

async function clientFor(profile: Profile) {
  const credentials = await getProfileCredentials(profile.id);
  if (!credentials?.secret) throw new Error("Enter credentials for this browser session.");
  if (profile.provider === "qbittorrent") {
    return new QBittorrentClient(profile.url, credentials.secret, profile.username);
  }

  const existing = synologyClients.get(profile.id);
  if (existing) return existing;
  const authKey = `plusAuth:${profile.id}`;
  const client = new SynologyClient(
    async () => {
      const current = await getProfileCredentials(profile.id);
      return current?.secret
        ? {
            baseUrl: profile.url,
            username: profile.username,
            password: current.secret,
            deviceToken: current.deviceToken,
            session: SessionName.DownloadStation,
          }
        : { type: "missing-config", which: "password" };
    },
    async (login) => {
      const saved = (await browser.storage.session.get(authKey))[authKey] as
        { password: string; result: SynologyLoginResult } | undefined;
      return saved?.password === login.password ? saved.result : undefined;
    },
    async (login, result) => {
      if (result) {
        await browser.storage.session.set({ [authKey]: { password: login.password, result } });
      } else {
        await browser.storage.session.set({ [authKey]: null });
      }
    },
  );
  synologyClients.set(profile.id, client);
  return client;
}

function validateDownload(url: string) {
  const protocol = URL.parse(url)?.protocol.slice(0, -1);
  if (!protocol || !ALL_DOWNLOADABLE_PROTOCOLS.includes(protocol)) {
    throw new Error("Enter a supported download link.");
  }
}

export function addProfileDownload(profile: Profile, url: string) {
  return schedule(profile.id, async () => {
    const active = (await getPreferences()).profiles.find(({ id }) => id === profile.id);
    if (!active) throw new Error("Server profile removed.");
    await addDownload(active, url);
  });
}

async function addDownload(profile: Profile, url: string) {
  validateDownload(url);
  const client = await clientFor(profile);
  if (client instanceof QBittorrentClient) {
    if (!isTorrentUrl(url)) throw new Error("qBittorrent requires a magnet or .torrent link.");
    await client.add(url);
  } else {
    requireSynologySuccess(
      await client.DownloadStation.Task.Create({ uri: [url.replaceAll(",", "%2C")] }),
    );
  }
}

async function run(command: ProfileCommand): Promise<DashboardTask[]> {
  const profile = (await getPreferences()).profiles.find(({ id }) => id === command.profile);
  if (command.action === "forget") {
    if (profile) throw new Error("Remove the profile before forgetting its credentials.");
    synologyClients.delete(command.profile);
    await browser.storage.session.set({
      [`plusCredentials:${command.profile}`]: null,
      [`plusAuth:${command.profile}`]: null,
    });
    return [];
  }
  if (!profile && command.profile !== LEGACY_PROFILE) throw new Error("Server profile removed.");
  if (command.action === "add") {
    if (profile) {
      await addDownload(profile, command.url);
    } else {
      validateDownload(command.url);
      requireSynologySuccess(
        await singleton.DownloadStation.Task.Create({
          uri: [command.url.replaceAll(",", "%2C")],
        }),
      );
    }
    return [];
  }

  if (command.action === "connect" && profile) {
    const verified = await verifyConnection(profile, command);
    await persistConnection(profile.id, command.secret, verified);
  }

  const client = profile ? await clientFor(profile) : singleton;
  if (client instanceof QBittorrentClient) {
    if (command.action === "list" || command.action === "connect") {
      return (await client.list()).map((torrent) => ({
        id: torrent.hash,
        title: torrent.name,
        status: torrent.state,
        progress: torrent.progress,
      }));
    }
    await client.action(command.action, command.task);
    return [];
  }

  if (command.action === "list" || command.action === "connect") {
    const { tasks } = requireSynologySuccess(
      await client.DownloadStation.Task.List({ additional: ["transfer"] }),
    );
    return tasks.map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      progress: task.size ? (task.additional?.transfer?.size_downloaded ?? 0) / task.size : 0,
    }));
  }
  const options = { id: [command.task] };
  const result =
    command.action === "start"
      ? await client.DownloadStation.Task.Resume(options)
      : command.action === "stop"
        ? await client.DownloadStation.Task.Pause(options)
        : await client.DownloadStation.Task.Delete({ ...options, force_complete: false });
  if (requireSynologySuccess(result).some(({ error }) => error !== 0)) {
    throw new Error("Download Station rejected the task action.");
  }
  return [];
}

async function verifyConnection(
  profile: Profile,
  login: ConnectionInput,
): Promise<VerifiedConnection> {
  if (!login.secret) throw new Error("Enter your credentials.");
  if (profile.provider === "qbittorrent") {
    await new QBittorrentClient(profile.url, login.secret, profile.username).list();
    return {};
  }

  let auth: SynologyLoginResult | undefined;
  const client = new SynologyClient(
    async () => ({
      baseUrl: profile.url,
      username: profile.username,
      password: login.secret,
      otpCode: login.otp,
      rememberDevice: login.rememberDevice,
      session: SessionName.DownloadStation,
    }),
    async () => auth,
    async (_key, result) => {
      auth = result;
    },
  );
  const { sid, did } = requireSynologySuccess(await client.Auth.Login());
  requireSynologySuccess(await client.DownloadStation.Task.List({ limit: 1 }));
  return { sid: auth && "sid" in auth ? auth.sid : sid, deviceToken: did };
}

async function persistConnection(id: string, secret: string, verified: VerifiedConnection) {
  await browser.storage.session.set({
    [`plusCredentials:${id}`]: { secret, deviceToken: verified.deviceToken },
    [`plusAuth:${id}`]: verified.sid ? { password: secret, result: { sid: verified.sid } } : null,
  });
}

async function setup(message: ProfileSetupRequest): Promise<ProfileSetupResponse> {
  const draft = { ...message.draft, url: validateEndpoint(message.draft.url) };
  if (message.action === "test") return { verified: await verifyConnection(draft, message.login) };
  const preferences = await getPreferences();
  const existing = preferences.profiles.find(
    (profile) =>
      profile.provider === draft.provider &&
      profile.url === draft.url &&
      profile.username === draft.username,
  );
  const profileId = existing?.id ?? draft.id;
  if (existing) {
    await schedule(profileId, () => persistConnection(profileId, message.secret, message.verified));
  } else {
    await persistConnection(profileId, message.secret, message.verified);
    preferences.profiles = [...preferences.profiles, draft];
    try {
      await browser.storage.local.set({ plusPreferences: preferences });
    } catch (error) {
      await browser.storage.session.set({
        [`plusCredentials:${profileId}`]: null,
        [`plusAuth:${profileId}`]: null,
      });
      throw error;
    }
  }
  return { preferences, profileId };
}

function connectionError(error: unknown) {
  return {
    error:
      error instanceof Error && error.name === "Error"
        ? error.message
        : "Request failed. Check the connection.",
  };
}

export function registerProfiles() {
  browser.runtime.onMessage.addListener((message, sender) => {
    if (!sender.url?.startsWith(browser.runtime.getURL(""))) return undefined;
    if (message?.channel === "nas-plus-setup") {
      return schedule("setup", () => setup(message.command)).catch(connectionError);
    }
    if (message?.channel !== "nas-plus") return undefined;
    return schedule(message.command.profile, () => run(message.command)).then(
      (tasks): ProfileResponse => ({ tasks }),
      connectionError,
    );
  });
}
