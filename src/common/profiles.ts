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

export const LEGACY_PROFILE = "legacy";

export async function getPreferences(): Promise<ProfilePreferences> {
  const { plusPreferences } = await browser.storage.local.get("plusPreferences");
  return plusPreferences ?? { profiles: [], torrentTarget: "", otherTarget: "", theme: "auto" };
}

export async function getProfileCredentials(id: string): Promise<ProfileCredentials | undefined> {
  const key = `plusCredentials:${id}`;
  return (await browser.storage.session.get(key))[key];
}

export async function saveProfileCredentials(id: string, credentials: ProfileCredentials) {
  await browser.storage.session.set({ [`plusCredentials:${id}`]: credentials });
}

export function validateEndpoint(input: string): string {
  const url = new URL(input.trim());
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error(
      "Enter an HTTPS server address without credentials, query parameters or fragments.",
    );
  }
  return url.href.replace(/\/+$/, "");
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
