<script setup lang="ts">
import type { UserProfile } from "@shared/types";
import { AlertTriangle, Eye, Save, Shield, Trash2 } from "lucide-vue-next";
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { profile as profileApi } from "@/lib/api";
import { getCachedSession, signOut, updateCachedProfile } from "@/lib/auth";

const router = useRouter();

const loading = ref(true);
const saving = ref(false);
const error = ref<string | null>(null);
const success = ref<string | null>(null);
const profileData = ref<UserProfile | null>(null);

// Form state
const displayName = ref("");
const username = ref("");
const privacy = ref(0);

// Delete account state
const showDeleteConfirm = ref(false);
const deleteCountdown = ref(5);
const deleteReady = ref(false);
const deleting = ref(false);
let deleteTimer: ReturnType<typeof setInterval> | null = null;

onMounted(async () => {
	try {
		const session = await getCachedSession();
		if (!session.data) {
			router.replace("/login");
			return;
		}

		// Profile comes from the bootstrap cache — no separate fetch.
		const data = session.data.profile;
		profileData.value = data;
		displayName.value = data.displayName ?? "";
		username.value = data.shareSlug ?? "";
		privacy.value = data.privacy ?? 0;
	} catch {
		error.value = "Failed to load profile";
	} finally {
		loading.value = false;
	}
});

async function saveProfile() {
	saving.value = true;
	error.value = null;
	success.value = null;

	try {
		const updated = await profileApi.update({
			displayName: displayName.value || undefined,
			shareSlug: username.value || null,
			privacy: privacy.value,
		});
		profileData.value = updated;
		// Keep the bootstrap cache in sync so Dashboard and subsequent page
		// loads see the new display name / slug / privacy without refetching.
		updateCachedProfile(updated);
		success.value = "Profile updated";
		setTimeout(() => (success.value = null), 3000);
	} catch (err: any) {
		error.value = err.message ?? "Failed to update profile";
	} finally {
		saving.value = false;
	}
}

function startDeleteConfirm() {
	showDeleteConfirm.value = true;
	deleteCountdown.value = 5;
	deleteReady.value = false;

	deleteTimer = setInterval(() => {
		deleteCountdown.value--;
		if (deleteCountdown.value <= 0) {
			deleteReady.value = true;
			if (deleteTimer) clearInterval(deleteTimer);
		}
	}, 1000);
}

function cancelDelete() {
	showDeleteConfirm.value = false;
	deleteReady.value = false;
	if (deleteTimer) clearInterval(deleteTimer);
}

async function confirmDelete() {
	if (!deleteReady.value) return;
	deleting.value = true;

	try {
		await profileApi.deleteAccount();
		await signOut();
		window.location.href = "/";
	} catch (err: any) {
		error.value = `Failed to delete account: ${err.message ?? ""}`;
		deleting.value = false;
	}
}
</script>

<template>
  <div class="profile-page">
    <h1 class="page-title">Profile Settings</h1>

    <div v-if="loading" class="placeholder">Loading...</div>

    <template v-else>
      <!-- Settings form -->
      <div class="settings-section">
        <div class="setting-group">
          <label class="setting-label">
            <span class="setting-name">Display Name</span>
            <input
              v-model="displayName"
              type="text"
              placeholder="Your display name"
              class="setting-input"
            />
          </label>
        </div>

        <div class="setting-group">
          <label class="setting-label">
            <span class="setting-name">Username</span>
            <span class="setting-hint">Your unique profile URL. Others can find you at /u/{{ username || '...' }}</span>
            <input
              v-model="username"
              type="text"
              placeholder="your-username"
              pattern="[a-zA-Z0-9_-]+"
              class="setting-input"
            />
          </label>
        </div>

        <div class="setting-group">
          <span class="setting-name">
            <Shield :size="14" />
            Privacy
          </span>
          <span class="setting-hint">Who can see your villages and collection data</span>
          <div class="privacy-options">
            <label class="privacy-option" :class="{ selected: privacy === 0 }">
              <input type="radio" v-model="privacy" :value="0" />
              <Eye :size="14" />
              <div>
                <span class="privacy-label">Public</span>
                <span class="privacy-desc">Anyone can view</span>
              </div>
            </label>
            <label class="privacy-option" :class="{ selected: privacy === 1 }">
              <input type="radio" v-model="privacy" :value="1" />
              <Shield :size="14" />
              <div>
                <span class="privacy-label">Friends Only</span>
                <span class="privacy-desc">Only accepted friends</span>
              </div>
            </label>
            <label class="privacy-option" :class="{ selected: privacy === 2 }">
              <input type="radio" v-model="privacy" :value="2" />
              <AlertTriangle :size="14" />
              <div>
                <span class="privacy-label">Private</span>
                <span class="privacy-desc">Only you</span>
              </div>
            </label>
          </div>
        </div>

        <!-- Messages -->
        <div v-if="error" class="message alert-error">{{ error }}</div>
        <div v-if="success" class="message alert-success">{{ success }}</div>

        <button class="btn-save ac-btn ac-btn--primary" :disabled="saving" @click="saveProfile">
          <Save :size="14" />
          {{ saving ? 'Saving...' : 'Save Changes' }}
        </button>
      </div>

      <!-- Danger zone -->
      <div class="danger-zone">
        <h2 class="subsection-title">Danger Zone</h2>

        <div v-if="!showDeleteConfirm" class="danger-action">
          <div>
            <span class="danger-title">Delete Account</span>
            <span class="danger-desc">Permanently delete your account, villages, and all collection data. This cannot be undone.</span>
          </div>
          <button class="ac-btn ac-btn--danger-outline" @click="startDeleteConfirm">
            <Trash2 :size="14" />
            Delete Account
          </button>
        </div>

        <div v-else class="delete-confirm">
          <AlertTriangle :size="20" />
          <p>Are you sure? This will permanently delete:</p>
          <ul>
            <li>Your profile and settings</li>
            <li>All your villages and their collection data</li>
            <li>All friend connections</li>
          </ul>
          <div class="delete-actions">
            <button
              class="ac-btn ac-btn--danger"
              :disabled="!deleteReady || deleting"
              @click="confirmDelete"
            >
              <Trash2 :size="14" />
              <template v-if="deleting">Deleting...</template>
              <template v-else-if="!deleteReady">Delete ({{ deleteCountdown }}s)</template>
              <template v-else>Delete My Account</template>
            </button>
            <button class="ac-btn ac-btn--ghost" @click="cancelDelete">Cancel</button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.profile-page h1 {
  margin-bottom: var(--space-8);
}

/* Settings */

.settings-section {
  background: var(--accent-surface);
  border-radius: var(--radius-blob-wide);
  padding: var(--space-8);
  margin-bottom: var(--space-9);
  box-shadow: var(--shadow-sm);
}

.setting-group {
  margin-bottom: var(--space-7);
}

.setting-name {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  margin-bottom: var(--space-1);
}

.setting-hint {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  margin-bottom: var(--space-2);
}

.setting-input {
  width: 100%;
  max-width: 24rem;
  padding: var(--space-3) var(--space-5);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-md);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: var(--text-md);
  font-weight: var(--weight-normal);
  outline: none;
  transition: border-color 0.15s;
  box-sizing: border-box;
}

.setting-input:focus {
  border-color: var(--accent-primary);
}

/* Privacy options */

.privacy-options {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-width: 24rem;
}

.privacy-option {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-5);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.15s;
  color: var(--accent-text-muted);
}

.privacy-option:hover {
  border-color: var(--accent-primary);
}

.privacy-option.selected {
  border-color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 6%, transparent);
  color: var(--accent-primary);
}

.privacy-option input[type="radio"] {
  display: none;
}

.privacy-label {
  display: block;
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.privacy-desc {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

/* Messages */

.message {
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  padding: var(--space-3) var(--space-5);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-6);
}

/* Keep the no-lift override for the disabled state since the global
   `button:disabled` rule handles cursor/opacity but the .ac-btn hover
   lift still applies — this flattens it. */
.btn-save:disabled {
  transform: none;
}

/* Danger zone */

.danger-zone {
  border: 2px solid color-mix(in srgb, var(--color-rose-500) 25%, transparent);
  border-radius: var(--radius-blob-wide);
  padding: var(--space-8);
}

.danger-zone h2 {
  color: var(--color-rose-500);
  margin-bottom: var(--space-6);
}

.danger-action {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-6);
}

.danger-title {
  display: block;
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.danger-desc {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  margin-top: 0.15rem;
}


/* Delete confirmation */

.delete-confirm {
  color: var(--color-rose-500);
}

.delete-confirm p {
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
  margin: var(--space-5) 0 var(--space-3);
  color: var(--accent-text);
}

.delete-confirm ul {
  margin: 0 0 var(--space-6);
  padding-left: var(--space-8);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

.delete-confirm li {
  margin-bottom: var(--space-1);
}

.delete-actions {
  display: flex;
  gap: var(--space-3);
}

</style>
