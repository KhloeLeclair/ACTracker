<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { friends as friendsApi, type FriendsResponse } from '@/lib/api'
import { UserPlus, Check, X, Users, Clock, ExternalLink } from 'lucide-vue-next'

const loading = ref(true)
const data = ref<FriendsResponse | null>(null)
const error = ref<string | null>(null)
const actionLoading = ref<string | null>(null)

async function fetchFriends() {
  loading.value = true
  try {
    data.value = await friendsApi.list()
  } catch (err: any) {
    error.value = err.message ?? 'Failed to load friends'
  } finally {
    loading.value = false
  }
}

/** Apply an optimistic update to `data.value` and return a rollback function
 *  that restores the previous state. The whole FriendsResponse is small so a
 *  shallow clone-and-replace is fine. */
function optimistic(mutate: (d: FriendsResponse) => FriendsResponse): () => void {
  const prev = data.value
  if (!prev) return () => {}
  const next: FriendsResponse = {
    friends: [...prev.friends],
    pending: [...prev.pending],
  }
  data.value = mutate(next)
  return () => { data.value = prev }
}

async function acceptRequest(friendshipId: string) {
  actionLoading.value = friendshipId
  const rollback = optimistic((d) => {
    const idx = d.pending.findIndex((p) => p.friendship.id === friendshipId)
    if (idx === -1) return d
    const [moved] = d.pending.splice(idx, 1)
    d.friends.push({
      friendship: { ...moved.friendship, status: 'accepted' },
      user: moved.user,
    })
    return d
  })
  try {
    await friendsApi.accept(friendshipId)
  } catch (err: any) {
    rollback()
    error.value = err.message ?? 'Failed to accept request'
  } finally {
    actionLoading.value = null
  }
}

async function declineOrRemove(friendshipId: string) {
  actionLoading.value = friendshipId
  const rollback = optimistic((d) => {
    d.friends = d.friends.filter((f) => f.friendship.id !== friendshipId)
    d.pending = d.pending.filter((p) => p.friendship.id !== friendshipId)
    return d
  })
  try {
    await friendsApi.remove(friendshipId)
  } catch (err: any) {
    rollback()
    error.value = err.message ?? 'Failed to remove'
  } finally {
    actionLoading.value = null
  }
}

const incomingRequests = computed(() =>
  data.value?.pending.filter(p => p.direction === 'incoming') ?? []
)

const outgoingRequests = computed(() =>
  data.value?.pending.filter(p => p.direction === 'outgoing') ?? []
)

const friends = computed(() => data.value?.friends ?? [])

onMounted(fetchFriends)
</script>

<template>
  <div class="friends-page">
    <h1>Friends</h1>

    <div v-if="loading" class="placeholder">Loading...</div>

    <template v-else>
      <!-- Incoming requests -->
      <section v-if="incomingRequests.length > 0" class="friend-section">
        <h2><Clock :size="16" /> Friend Requests</h2>
        <div class="friend-list">
          <div v-for="req in incomingRequests" :key="req.friendship.id" class="friend-card request-card">
            <component
              :is="req.user?.shareSlug ? 'RouterLink' : 'div'"
              :to="req.user?.shareSlug ? `/u/${req.user.shareSlug}` : undefined"
              class="friend-link"
            >
              <img
                v-if="req.user?.image"
                :src="req.user.image"
                class="friend-avatar"
              />
              <div class="friend-info">
                <span class="friend-name">{{ req.user?.name ?? 'Unknown' }}</span>
                <span class="friend-meta">Wants to be friends</span>
              </div>
            </component>
            <div class="request-actions">
              <button
                class="btn-accept"
                :disabled="actionLoading === req.friendship.id"
                @click="acceptRequest(req.friendship.id)"
              >
                <Check :size="14" />
                Accept
              </button>
              <button
                class="btn-decline"
                :disabled="actionLoading === req.friendship.id"
                @click="declineOrRemove(req.friendship.id)"
              >
                <X :size="14" />
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Friends list -->
      <section class="friend-section">
        <h2><Users :size="16" /> Friends ({{ friends.length }})</h2>
        <div v-if="friends.length > 0" class="friend-list">
          <div v-for="f in friends" :key="f.friendship.id" class="friend-card">
            <component
              :is="f.user?.shareSlug ? 'RouterLink' : 'div'"
              :to="f.user?.shareSlug ? `/u/${f.user.shareSlug}` : undefined"
              class="friend-link"
            >
              <img
                v-if="f.user?.image"
                :src="f.user.image"
                class="friend-avatar"
              />
              <div class="friend-info">
                <span class="friend-name">{{ f.user?.name ?? 'Unknown' }}</span>
              </div>
            </component>
            <div class="friend-actions">
              <button
                class="btn-remove"
                :disabled="actionLoading === f.friendship.id"
                @click="declineOrRemove(f.friendship.id)"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
        <div v-else class="empty-state">
          <p>You don't have any friends yet.</p>
          <p class="empty-hint">To add a friend, visit their profile page and click "Add Friend".</p>
        </div>
      </section>

      <!-- Outgoing requests -->
      <section v-if="outgoingRequests.length > 0" class="friend-section">
        <h2>Pending Requests</h2>
        <div class="friend-list">
          <div v-for="req in outgoingRequests" :key="req.friendship.id" class="friend-card pending-card">
            <component
              :is="req.user?.shareSlug ? 'RouterLink' : 'div'"
              :to="req.user?.shareSlug ? `/u/${req.user.shareSlug}` : undefined"
              class="friend-link"
            >
              <img
                v-if="req.user?.image"
                :src="req.user.image"
                class="friend-avatar"
              />
              <div class="friend-info">
                <span class="friend-name">{{ req.user?.name ?? 'Unknown' }}</span>
                <span class="friend-meta">Request sent</span>
              </div>
            </component>
            <button
              class="btn-cancel"
              :disabled="actionLoading === req.friendship.id"
              @click="declineOrRemove(req.friendship.id)"
            >
              Cancel
            </button>
          </div>
        </div>
      </section>

      <div v-if="error" class="error-msg">{{ error }}</div>
    </template>
  </div>
</template>

<style scoped>
.friends-page h1 {
  font-size: 2rem;
  font-weight: 900;
  margin: 0 0 1.5rem;
}

.friend-section {
  margin-bottom: 2rem;
}

.friend-section h2 {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 1rem;
  font-weight: 800;
  margin: 0 0 0.75rem;
}

.friend-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.friend-card {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.6rem 0.85rem;
  background: var(--accent-surface);
  border-radius: 0.7rem 0.9rem 0.8rem 1rem / 0.9rem 0.7rem 1rem 0.8rem;
}

.friend-link {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex: 1;
  min-width: 0;
  text-decoration: none;
  color: inherit;
  padding: 0.2rem;
  margin: -0.2rem;
  border-radius: var(--radius-sm);
  transition: background 0.15s;
}

a.friend-link:hover {
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}

a.friend-link:hover .friend-name {
  color: var(--accent-primary);
}

.request-card {
  background: color-mix(in srgb, var(--accent-primary) 5%, var(--accent-surface));
}

.friend-avatar {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: var(--radius-full);
  object-fit: cover;
  flex-shrink: 0;
}

.friend-info {
  flex: 1;
  min-width: 0;
}

.friend-name {
  display: block;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--accent-text);
}

.friend-meta {
  display: block;
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}

.request-actions {
  display: flex;
  gap: 0.3rem;
}

.btn-accept {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.3rem 0.6rem;
  background: var(--accent-primary);
  color: white;
  border: none;
  border-radius: var(--radius-sm);
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.75rem;
  cursor: pointer;
}

.btn-decline {
  display: flex;
  align-items: center;
  padding: 0.3rem;
  background: none;
  color: var(--accent-text-muted);
  border: 1.5px solid color-mix(in srgb, var(--accent-text-muted) 25%, transparent);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}

.btn-decline:hover {
  color: var(--color-rose-500);
  border-color: var(--color-rose-500);
}

.btn-remove, .btn-cancel {
  padding: 0.25rem 0.5rem;
  background: none;
  color: var(--accent-text-muted);
  border: 1.5px solid color-mix(in srgb, var(--accent-text-muted) 20%, transparent);
  border-radius: var(--radius-sm);
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: 0.75rem;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}

.btn-remove:hover {
  color: var(--color-rose-500);
  border-color: var(--color-rose-500);
}

.btn-accept:disabled, .btn-decline:disabled, .btn-remove:disabled, .btn-cancel:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.empty-state {
  text-align: center;
  padding: 3rem 2rem;
  background: var(--accent-surface);
  border-radius: 1.2rem 1.5rem 1.3rem 1.6rem / 1.5rem 1.1rem 1.6rem 1.3rem;
}

.empty-state p {
  margin: 0 0 0.5rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}

.empty-hint {
  font-size: 0.85rem;
  opacity: 0.7;
}

.error-msg {
  padding: 0.5rem 0.75rem;
  background: color-mix(in srgb, var(--color-rose-500) 10%, transparent);
  color: var(--color-rose-500);
  font-size: 0.85rem;
  font-weight: 600;
  border-radius: var(--radius-md);
  margin-top: 1rem;
}
</style>
