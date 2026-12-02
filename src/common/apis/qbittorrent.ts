interface Torrent {
  hash: string;
  name: string;
  state: string;
  progress: number;
}

export class QBittorrentClient {
  constructor(
    private url: string,
    private key: string,
  ) {}

  private async request(endpoint: string, body?: URLSearchParams) {
    const response = await fetch(`${this.url}/api/v2/${endpoint}`, {
      method: body ? "POST" : "GET",
      body,
      headers: { Authorization: `Bearer ${this.key}` },
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw new Error(
        response.status === 401 || response.status === 403
          ? "qBittorrent rejected the API key or request."
          : `qBittorrent Web API returned HTTP ${response.status}.`,
      );
    }
    return response;
  }

  async list(): Promise<Torrent[]> {
    return (await this.request("torrents/info")).json();
  }

  async add(url: string) {
    const response = await this.request("torrents/add", new URLSearchParams({ urls: url }));
    if ((await response.text()).trim() !== "Ok.")
      throw new Error("qBittorrent rejected the download.");
  }

  async action(action: "stop" | "start" | "delete", hash: string) {
    if (!/^[a-f0-9]{40,64}$/i.test(hash)) throw new Error("Invalid torrent hash.");
    await this.request(
      `torrents/${action}`,
      new URLSearchParams({ hashes: hash, deleteFiles: "false" }),
    );
  }
}
