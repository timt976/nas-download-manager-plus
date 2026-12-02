import { cpSync, readFileSync, writeFileSync } from "node:fs";

const manifestPath = "dist/manifest.json";
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const { scripts, service_worker, ...background } = manifest.background;
if (!scripts?.length || !service_worker) {
  throw new Error("The Parcel manifest must include both browser entry points.");
}

const {
  browser_specific_settings: geckoSettings,
  minimum_chrome_version: chromiumMinimum,
  ...common
} = manifest;
cpSync("dist", "dist-firefox", { recursive: true });
writeFileSync(
  "dist-firefox/manifest.json",
  JSON.stringify({
    ...common,
    browser_specific_settings: geckoSettings,
    background: { ...background, scripts },
  }),
);
writeFileSync(
  manifestPath,
  JSON.stringify({
    ...common,
    minimum_chrome_version: chromiumMinimum,
    background: { ...background, service_worker },
  }),
);
