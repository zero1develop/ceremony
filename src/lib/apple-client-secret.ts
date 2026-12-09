import { createPrivateKey, sign } from "node:crypto";

const APPLE_CLIENT_SECRET_LIFETIME_SECONDS = 180 * 24 * 60 * 60;

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function createAppleClientSecret({
  clientId,
  teamId,
  keyId,
  privateKey,
}: {
  clientId: string;
  teamId: string;
  keyId: string;
  privateKey: string;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlJson({ alg: "ES256", kid: keyId });
  const payload = base64UrlJson({
    iss: teamId,
    iat: now,
    exp: now + APPLE_CLIENT_SECRET_LIFETIME_SECONDS,
    aud: "https://appleid.apple.com",
    sub: clientId,
  });
  const signingInput = `${header}.${payload}`;
  const normalizedPrivateKey = privateKey.replace(/\\n/g, "\n");
  const signature = sign("sha256", Buffer.from(signingInput), {
    key: createPrivateKey(normalizedPrivateKey),
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");

  return `${signingInput}.${signature}`;
}
