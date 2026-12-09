import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    participantId: string;
    participantName: string;
    authProvider: "github" | "twitter" | "google" | "apple";
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    participantId?: string;
    participantName?: string;
    authProvider?: "github" | "twitter" | "google" | "apple";
    // GitHub access token (gist scope). Server-only: read via getToken in the
    // attestation route; never exposed to the client session.
    accessToken?: string;
  }
}
