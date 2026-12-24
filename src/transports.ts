import { vapidPublicKey } from "./vapid";

/** A transport is on when all of its variables are set, so a self-hosted server needs keys only for what it uses. */
const REQUIRED_ENV: Record<string, string[]> = {
  ios: ["APNS_P8", "APNS_P8_KID", "APPLE_TEAM_ID", "APNS_TOPIC"],
  android: ["GOOGLE_KEY_FILE", "GOOGLE_PROJECT_ID"],
  unifiedpush: ["VAPID_PRIVATE_KEY"],
};

export function transportEnabled(os: unknown): boolean {
  if (typeof os !== "string" || !Object.prototype.hasOwnProperty.call(REQUIRED_ENV, os)) return false;
  return REQUIRED_ENV[os].every((name) => !!process.env[name]);
}

export function anyTransportEnabled(): boolean {
  return Object.keys(REQUIRED_ENV).some(transportEnabled);
}

/** What is wrong with the configuration, if anything. A transport with only some of its variables is a typo, not a choice. */
export function transportConfigError(): string | undefined {
  for (const os of Object.keys(REQUIRED_ENV)) {
    const missing = REQUIRED_ENV[os].filter((name) => !process.env[name]);
    if (missing.length && missing.length < REQUIRED_ENV[os].length) return `${os} transport is missing ${missing.join(", ")}`;
  }
  if (process.env.VAPID_PRIVATE_KEY && !vapidPublicKey()) return "VAPID_PRIVATE_KEY is not a base64url P-256 private key";
  if (!anyTransportEnabled()) return "no push transport is configured";
}
