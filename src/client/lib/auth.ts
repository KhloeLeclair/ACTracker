import { createAuthClient } from 'better-auth/vue'

export const authClient = createAuthClient({
  baseURL: window.location.origin,
})

export const { signIn, signOut, signUp, useSession } = authClient
