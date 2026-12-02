import { QBittorrentClient } from "../../src/common/apis/qbittorrent";
import {
  SessionName,
  SynologyClient,
  type SynologyLoginResult,
} from "../../src/common/apis/synology";
import {
  type ProfilePreferences,
  profileAddress,
  routeLink,
  validateEndpoint,
} from "../../src/common/profiles";

const fetchMock = jest.spyOn(globalThis, "fetch");

afterEach(() => fetchMock.mockReset());

test("routes torrent and ordinary links to their different profiles", () => {
  const endpoint = "https://nas.example";
  const preferences: ProfilePreferences = {
    profiles: [
      { id: "q", name: "Torrents", provider: "qbittorrent", url: endpoint, username: "" },
      { id: "s", name: "NAS", provider: "synology", url: endpoint, username: "test" },
    ],
    torrentTarget: "q",
    otherTarget: "s",
    theme: "auto",
  };
  expect(routeLink("magnet:?xt=urn:btih:test", preferences)?.id).toBe("q");
  expect(routeLink("https://example.test/files/Linux.TORRENT?source=mirror", preferences)?.id).toBe(
    "q",
  );
  expect(routeLink("https://example.test/files/archive.zip", preferences)?.id).toBe("s");
  expect(
    routeLink("https://example.test/archive.zip", { ...preferences, otherTarget: "" }),
  ).toBeUndefined();
});

test("rejects unsupported protocols or credential-bearing endpoints", () => {
  expect(validateEndpoint("https://nas.example:5001/")).toBe("https://nas.example:5001");
  expect(() => validateEndpoint("ftp://nas.example")).toThrow();
  expect(() => validateEndpoint("https://name:password@nas.example")).toThrow();
  expect(() => validateEndpoint("https://nas.example/?token=test")).toThrow();
});

test("builds a direct HTTPS address from the connection form", () => {
  expect(profileAddress("nas.example", "8095", "http")).toBe("http://nas.example:8095");
  expect(profileAddress("http://nas.example:8095", "", "http")).toBe("http://nas.example:8095");
  expect(profileAddress("nas.example", "5001")).toBe("https://nas.example:5001");
  expect(profileAddress("https://nas.example/qbt/", "")).toBe("https://nas.example/qbt");
  expect(profileAddress("[::1]", "8095")).toBe("https://[::1]:8095");
  expect(() => profileAddress("nas.example", "65536")).toThrow("port");
  expect(() => profileAddress("http://nas.example", "")).toThrow("protocol");
});

test("identifies QuickConnect portal links over HTTP and HTTPS", () => {
  expect(() => validateEndpoint("http://QuickConnect.to/example")).toThrow(
    "QuickConnect browser link",
  );
  expect(() => validateEndpoint("https://quickconnect.to./example")).toThrow(
    "QuickConnect browser link",
  );
  expect(() => validateEndpoint("https://example.quickconnect.to/https_first")).toThrow(
    "QuickConnect browser link",
  );
});

test("uses the qBittorrent API, refuses redirects and keeps files on removal", async () => {
  const hash = "a".repeat(40);
  const client = new QBittorrentClient("https://nas.example/qbt", "fake-key");
  fetchMock
    .mockResolvedValueOnce(
      Response.json([{ hash, name: "Linux", state: "downloading", progress: 0.4 }]),
    )
    .mockResolvedValueOnce(new Response("Ok."))
    .mockResolvedValueOnce(new Response())
    .mockResolvedValueOnce(new Response("", { status: 403 }));
  expect((await client.list())[0].hash).toBe(hash);
  await client.add("magnet:?xt=urn:btih:test");
  await client.action("delete", hash);
  await expect(client.list()).rejects.toThrow("rejected");
  expect(fetchMock).toHaveBeenNthCalledWith(
    1,
    "https://nas.example/qbt/api/v2/torrents/info",
    expect.objectContaining({
      redirect: "error",
      credentials: "omit",
      headers: { Authorization: "Bearer fake-key" },
    }),
  );
  const [, add] = fetchMock.mock.calls[1];
  expect((add?.body as URLSearchParams).get("urls")).toBe("magnet:?xt=urn:btih:test");
  const [, remove] = fetchMock.mock.calls[2];
  expect((remove?.body as URLSearchParams).get("deleteFiles")).toBe("false");
});

test("authenticates with the qBittorrent Web UI username and password", async () => {
  fetchMock.mockResolvedValueOnce(Response.json([]));
  const client = new QBittorrentClient("https://nas.example/qbt", "mock:pássword", "tester");
  expect(await client.list()).toEqual([]);
  const [, request] = fetchMock.mock.calls[0];
  expect(request).toMatchObject({
    credentials: "omit",
    redirect: "error",
    headers: { Authorization: `Basic ${Buffer.from("tester:mock:pássword").toString("base64")}` },
  });
});

test("accepts current qBittorrent JSON responses for queued adds", async () => {
  const client = new QBittorrentClient("https://nas.example/qbt", "fake-key");
  fetchMock.mockResolvedValueOnce(Response.json({ pending_count: 1 }, { status: 202 }));
  await expect(client.add("magnet:?xt=urn:btih:test")).resolves.toBeUndefined();
});

test("submits TOTP in the login body and recovers an expired session with the device token", async () => {
  let auth: SynologyLoginResult | undefined;
  let otpCode: string | undefined = "123456";
  const deviceToken = "trusted";
  const client = new SynologyClient(
    async () => ({
      baseUrl: "https://nas.example",
      username: "tester",
      password: "fake-password",
      session: SessionName.DownloadStation,
      ...(otpCode ? { otpCode, rememberDevice: true } : { deviceToken }),
    }),
    async () => auth,
    async (_login, next) => {
      auth = next;
    },
  );
  fetchMock
    .mockResolvedValueOnce(Response.json({ success: true, data: { sid: "old", did: "trusted" } }))
    .mockResolvedValueOnce(Response.json({ success: false, error: { code: 106 } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { sid: "new" } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { tasks: [] } }));
  const login = await client.Auth.Login();
  expect(login).toMatchObject({ success: true });
  otpCode = undefined;
  expect(await client.DownloadStation.Task.List()).toMatchObject({ success: true });
  const [loginUrl, loginRequest] = fetchMock.mock.calls[0];
  expect(loginUrl).toBe("https://nas.example/webapi/auth.cgi");
  expect(loginRequest).toMatchObject({ method: "POST", redirect: "error" });
  expect((loginRequest?.body as URLSearchParams).get("otp_code")).toBe("123456");
  expect((loginRequest?.body as URLSearchParams).get("enable_device_token")).toBe("yes");
  const [, recovery] = fetchMock.mock.calls[2];
  expect((recovery?.body as URLSearchParams).get("device_id")).toBe("trusted");
  expect((recovery?.body as URLSearchParams).get("otp_code")).toBeNull();
  expect(String(fetchMock.mock.calls[3][0])).toContain("_sid=new");
});
