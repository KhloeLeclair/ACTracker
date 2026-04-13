<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { authClient, signOut } from '@/lib/auth'
import { profile as profileApi } from '@/lib/api'
import { ProfilePrivacy } from '@shared/types'
import type { UserProfile } from '@shared/types'
import { Save, Trash2, AlertTriangle, Eye, Shield } from 'lucide-vue-next'

const router = useRouter()

const loading = ref(true)
const saving = ref(false)
const error = ref<string | null>(null)
const success = ref<string | null>(null)
const profileData = ref<UserProfile | null>(null)

// Form state
const displayName = ref('')
const username = ref('')
const privacy = ref(0)

// Delete account state
const showDeleteConfirm = ref(false)
const deleteCountdown = ref(5)
const deleteReady = ref(false)
const deleting = ref(false)
let deleteTimer: ReturnType<typeof setInterval> | null = null

onMounted(async () => {
  try {
    const session = await authClient.getSession()
    if (!session.data) {
      router.replace('/login')
      return
    }

    const data = await profileApi.get()
    profileData.value = data
    displayName.value = data.displayName ?? ''
    username.value = data.shareSlug ?? ''
    privacy.value = data.privacy ?? 0
  } catch {
    error.value = 'Failed to load profile'
  } finally {
    loading.value = false
  }
})

async function saveProfile() {
  saving.value = true
  error.value = null
  success.value = null

  try {
    const updated = await profileApi.update({
      displayName: displayName.value || undefined,
      shareSlug: username.value || null,
      privacy: privacy.value,
    })
    profileData.value = updated
    success.value = 'Profile updated'
    setTimeout(() => success.value = null, 3000)
  } catch (err: any) {
    error.value = err.message ?? 'Failed to update profile'
  } finally {
    saving.value = false
  }
}

function startDeleteConfirm() {
  showDeleteConfirm.value = true
  deleteCountdown.value = 5
  deleteReady.value = false

  deleteTimer = setInterval(() => {
    deleteCountdown.value--
    if (deleteCountdown.value <= 0) {
      deleteReady.value = true
      if (deleteTimer) clearInterval(deleteTimer)
    }
  }, 1000)
}

function cancelDelete() {
  showDeleteConfirm.value = false
  deleteReady.value = false
  if (deleteTimer) clearInterval(deleteTimer)
}

async function confirmDelete() {
  if (!deleteReady.value) return
  deleting.value = true

  try {
    await profileApi.deleteAccount()
    await signOut()
    window.location.href = '/'
  } catch (err: any) {
    error.value = 'Failed to delete account: ' + (err.message ?? '')
    deleting.value = false
  }
}

</script>

<template>
  <div class="profile-page">
    <h1>Profile Settings</h1>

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
        <div v-if="error" class="message error-message">{{ error }}</div>
        <div v-if="success" class="message success-message">{{ success }}</div>

        <button class="btn-save" :disabled="saving" @click="saveProfile">
          <Save :size="14" />
          {{ saving ? 'Saving...' : 'Save Changes' }}
        </button>
      </div>

      <!-- Danger zone -->
      <div class="danger-zone">
        <h2>Danger Zone</h2>

        <div v-if="!showDeleteConfirm" class="danger-action">
          <div>
            <span class="danger-title">Delete Account</span>
            <span class="danger-desc">Permanently delete your account, villages, and all collection data. This cannot be undone.</span>
          </div>
          <button class="btn-danger" @click="startDeleteConfirm">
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
              class="btn-danger-confirm"
              :disabled="!deleteReady || deleting"
              @click="confirmDelete"
            >
              <Trash2 :size="14" />
              <template v-if="deleting">Deleting...</template>
              <template v-else-if="!deleteReady">Delete ({{ deleteCountdown }}s)</template>
              <template v-else>Delete My Account</template>
            </button>
            <button class="btn-cancel" @click="cancelDelete">Cancel</button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.profile-page h1 {
  font-size: 2rem;
  font-weight: 900;
  margin: 0 0 1.5rem;
}

/* Settings */

.settings-section {
  background: var(--accent-surface);
  border-radius: 1.2rem 1.5rem 1.3rem 1.6rem / 1.5rem 1.1rem 1.6rem 1.3rem;
  padding: 1.5rem;
  margin-bottom: 2rem;
  box-shadow: var(--shadow-sm);
}

.setting-group {
  margin-bottom: 1.25rem;
}

.setting-name {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--accent-text);
  margin-bottom: 0.25rem;
}

.setting-hint {
  display: block;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--accent-text-muted);
  margin-bottom: 0.4rem;
}

.setting-input {
  width: 100%;
  max-width: 24rem;
  padding: 0.5rem 0.75rem;
  border: 2px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-md);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: 0.9rem;
  font-weight: 600;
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
  gap: 0.4rem;
  max-width: 24rem;
}

.privacy-option {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.6rem 0.85rem;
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
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--accent-text);
}

.privacy-desc {
  display: block;
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}

/* Messages */

.message {
  font-size: 0.85rem;
  font-weight: 600;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  margin-bottom: 1rem;
}

.error-message {
  background: color-mix(in srgb, var(--color-rose-500) 10%, transparent);
  color: var(--color-rose-500);
}

.success-message {
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
  color: var(--accent-primary);
}

.btn-save {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  background: var(--accent-primary);
  color: white;
  border: none;
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.85rem;
  padding: 0.5rem 1rem;
  border-radius: 0.7rem 0.9rem 0.8rem 1rem / 0.9rem 0.7rem 1rem 0.8rem;
  cursor: pointer;
  transition: transform 0.1s, filter 0.15s;
}

.btn-save:hover {
  transform: translateY(-1px);
  filter: brightness(1.1);
}

.btn-save:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  transform: none;
}

/* Danger zone */

.danger-zone {
  border: 2px solid color-mix(in srgb, var(--color-rose-500) 25%, transparent);
  border-radius: 1.2rem 1.5rem 1.3rem 1.6rem / 1.5rem 1.1rem 1.6rem 1.3rem;
  padding: 1.5rem;
}

.danger-zone h2 {
  font-size: 1rem;
  font-weight: 800;
  color: var(--color-rose-500);
  margin: 0 0 1rem;
}

.danger-action {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.danger-title {
  display: block;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--accent-text);
}

.danger-desc {
  display: block;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--accent-text-muted);
  margin-top: 0.15rem;
}

.btn-danger {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  background: none;
  color: var(--color-rose-500);
  border: 2px solid var(--color-rose-500);
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.8rem;
  padding: 0.45rem 0.85rem;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.15s;
  white-space: nowrap;
}

.btn-danger:hover {
  background: var(--color-rose-500);
  color: white;
}

/* Delete confirmation */

.delete-confirm {
  color: var(--color-rose-500);
}

.delete-confirm p {
  font-size: 0.9rem;
  font-weight: 700;
  margin: 0.75rem 0 0.5rem;
  color: var(--accent-text);
}

.delete-confirm ul {
  margin: 0 0 1rem;
  padding-left: 1.5rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}

.delete-confirm li {
  margin-bottom: 0.2rem;
}

.delete-actions {
  display: flex;
  gap: 0.5rem;
}

.btn-danger-confirm {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  background: var(--color-rose-500);
  color: white;
  border: none;
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.8rem;
  padding: 0.45rem 0.85rem;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: filter 0.15s;
}

.btn-danger-confirm:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-cancel {
  background: color-mix(in srgb, var(--accent-text-muted) 15%, transparent);
  color: var(--accent-text-muted);
  border: none;
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.8rem;
  padding: 0.45rem 0.85rem;
  border-radius: var(--radius-md);
  cursor: pointer;
}
</style>
