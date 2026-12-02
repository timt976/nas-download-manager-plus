interface Torrent {
  hash: string;
  name: string;
  state: string;
  progress: number;
}

export class QBittorrentClient {
  constructor(
    private url: string,
    private secret: string,
    private username?: string,
  ) {}

  private async request(endpoint: string, body?: URLSearchParams) {
    const authorization = this.username
      ? `Basic ${btoa(Array.from(new TextEncoder().encode(`${this.username}:${this.secret}`), (byte) => String.fromCharCode(byte)).join(""))}`
      : `Bearer ${this.secret}`;
    const response = await fetch(`${this.url}/api/v2/${endpoint}`, {
      method: body ? "POST" : "GET",
      body,
      headers: { Authorization: authorization },
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw new Error(
        response.status === 401 || response.status === 403
          ? "qBittorrent rejected the credentials or request."
          : `qBittorrent Web API returned HTTP ${response.status}.`,
      );
    }
    return response;
  }

  async list(): Promise<Torrent[]> {
    const torrents: unknown = await (await this.request("torrents/info")).json();
    if (!Array.isArray(torrents))
      throw new Error("The server did not return a qBittorrent torrent list.");
    return torrents;
  }

  async add(url: string) {
    const response = await this.request("torrents/add", new URLSearchParams({ urls: url }));
    if (response.headers.get("content-type")?.startsWith("application/json")) {
      const result = await response.json();
      if (result.success_count > 0 || result.pending_count > 0) return;
      throw new Error("qBittorrent rejected the download.");
    }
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
