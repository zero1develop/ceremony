"use client";

import { useSession, signIn } from "next-auth/react";

export type AuthMethod = "github" | "twitter" | "google" | "apple";

export function useParticipant() {
  const { data: session, status } = useSession();

  const participantId = session?.participantId ?? null;
  const participantName = session?.participantName ?? "";
  const authProvider = session?.authProvider ?? null;
  const isAuthenticated = status === "authenticated";

  const authenticate = (method: AuthMethod) => {
    void signIn(method);
  };

  return {
    participantId,
    participantName,
    authProvider,
    isAuthenticated,
    authenticate,
  };
}
