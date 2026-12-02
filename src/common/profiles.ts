export interface Profile {
  id: string;
  name: string;
  provider: "synology" | "qbittorrent";
  url: string;
  username: string;
}

export interface ProfilePreferences {
  profiles: Profile[];
  torrentTarget: string;
  otherTarget: string;
  theme: "auto" | "light" | "dark";
}

export interface ProfileCredentials {
  secret: string;
  deviceToken?: string;
}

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
  | { preferences: ProfilePreferences; profileId: string }
  | { error: string };

export const LEGACY_PROFILE = "legacy";
export const originalSynologyProfile = {
  id: LEGACY_PROFILE,
  name: "Original Synology connection",
  provider: "synology",
} as const;

export async function getPreferences(): Promise<ProfilePreferences> {
  const { plusPreferences } = await browser.storage.local.get("plusPreferences");
  return plusPreferences ?? { profiles: [], torrentTarget: "", otherTarget: "", theme: "auto" };
}

export async function getProfileCredentials(id: string): Promise<ProfileCredentials | undefined> {
  const key = `plusCredentials:${id}`;
  return (await browser.storage.session.get(key))[key];
}

export function validateEndpoint(input: string): string {
  const url = new URL(input.trim());
  const host = url.hostname.replace(/\.$/, "");
  if (
    host === "quickconnect.to" ||
    host === "quickconnect.cn" ||
    ((host.endsWith(".quickconnect.to") || host.endsWith(".quickconnect.cn")) &&
      url.pathname === "/https_first")
  ) {
    throw new Error(
      "This is a QuickConnect browser link. Enter a direct HTTPS DSM address on your LAN or VPN.",
    );
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "Enter an HTTP or HTTPS server address without credentials, query parameters or fragments.",
    );
  }
  return url.href.replace(/\/+$/, "");
}

export function profileAddress(
  host: string,
  port: string,
  protocol: "http" | "https" = "https",
): string {
  const value = host.trim();
  const endpoint = new URL(
    /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `${protocol}://${value}`,
  );
  if (endpoint.protocol !== `${protocol}:`)
    throw new Error("Choose the protocol that matches the host address.");
  if (port) {
    if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
      throw new Error("Enter a port from 1 to 65535.");
    }
    endpoint.port = port;
  }
  return validateEndpoint(endpoint.href);
}

export function isTorrentUrl(input: string): boolean {
  const url = URL.parse(input);
  return (
    url?.protocol === "magnet:" ||
    ((url?.protocol === "http:" || url?.protocol === "https:") &&
      url.pathname.toLowerCase().endsWith(".torrent"))
  );
}

export function routeLink(url: string, preferences: ProfilePreferences): Profile | undefined {
  const torrent = isTorrentUrl(url);
  const profile = preferences.profiles.find(
    ({ id }) => id === (torrent ? preferences.torrentTarget : preferences.otherTarget),
  );
  return !torrent && profile?.provider === "qbittorrent" ? undefined : profile;
}
