<script setup lang="ts">
import { authClient } from "@/lib/auth";
</script>

<template>
  <div class="login">
    <div class="login-card">
      <h1>Welcome to ACTracker</h1>
      <p>Sign in to start tracking your Animal Crossing collection.</p>

      <div class="login-buttons">
        <button
          class="btn btn-discord"
          @click="() => authClient.signIn.social({ provider: 'discord', callbackURL: '/post-login' })"
        >
          Sign in with Discord
        </button>
        <button class="btn btn-google" disabled title="Coming soon">
          Sign in with Google
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login {
  display: flex;
  justify-content: center;
  padding-top: 4rem;
}

.login-card {
  background: var(--accent-surface);
  clip-path: url(#blob-panel);
  filter: drop-shadow(0 4px 12px rgba(107, 79, 46, 0.1));
  padding: var(--space-10);
  text-align: center;
  max-width: 24rem;
  width: 100%;
  animation: ac-pop-in 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}

.login-card h1 {
  font-size: 1.5rem;
  font-weight: var(--weight-heavy);
  margin-bottom: var(--space-3);
}

.login-card p {
  color: var(--accent-text-muted);
  margin-bottom: var(--space-9);
  line-height: 1.5;
}

.login-buttons {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.btn {
  display: block;
  width: 100%;
  padding: var(--space-5) var(--space-8);
  border-radius: var(--radius-blob-subtle);
  font-weight: var(--weight-medium);
  font-size: var(--text-md);
  border: none;
  cursor: pointer;
  font-family: var(--font-sans);
  transition: transform 0.1s, box-shadow 0.15s;
}

.btn:hover {
  transform: translateY(-1px);
  box-shadow: var(--shadow-md);
}

.btn-discord {
  background: #5865f2;
  color: white;
}

.btn-google {
  background: white;
  color: #333;
  border: 2px solid #e0e0e0;
}

.btn:disabled {
  transform: none;
  box-shadow: none;
}
</style>
