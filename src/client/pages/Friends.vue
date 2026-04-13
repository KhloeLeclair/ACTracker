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
    <h1 class="page-title">Friends</h1>

    <div v-if="loading" class="placeholder">Loading...</div>

    <template v-else>
      <!-- Incoming requests -->
      <section v-if="incomingRequests.length > 0" class="friend-section">
        <h2 class="subsection-title"><Clock :size="16" /> Friend Requests</h2>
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
              <div class="friend-info flex-min">
                <span class="friend-name">{{ req.user?.name ?? 'Unknown' }}</span>
                <span class="friend-meta">Wants to be friends</span>
              </div>
            </component>
            <div class="request-actions">
              <button
                class="ac-btn ac-btn--primary ac-btn--sm"
                :disabled="actionLoading === req.friendship.id"
                @click="acceptRequest(req.friendship.id)"
              >
                <Check :size="14" />
                Accept
              </button>
              <button
                class="ac-btn ac-btn--danger-ghost ac-btn--sm ac-btn--icon"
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
        <h2 class="subsection-title"><Users :size="16" /> Friends ({{ friends.length }})</h2>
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
              <div class="friend-info flex-min">
                <span class="friend-name">{{ f.user?.name ?? 'Unknown' }}</span>
              </div>
            </component>
            <div class="friend-actions">
              <button
                class="ac-btn ac-btn--danger-ghost ac-btn--sm"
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
        <h2 class="subsection-title">Pending Requests</h2>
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
              <div class="friend-info flex-min">
                <span class="friend-name">{{ req.user?.name ?? 'Unknown' }}</span>
                <span class="friend-meta">Request sent</span>
              </div>
            </component>
            <button
              class="ac-btn ac-btn--ghost ac-btn--sm"
              :disabled="actionLoading === req.friendship.id"
              @click="declineOrRemove(req.friendship.id)"
            >
              Cancel
            </button>
          </div>
        </div>
      </section>

      <div v-if="error" class="error-msg alert-error">{{ error }}</div>
    </template>
  </div>
</template>

<style scoped>
.friends-page h1 {
  margin-bottom: var(--space-8);
}

.friend-section {
  margin-bottom: var(--space-9);
}

.friend-section h2 {
  /* Layout for adjacent icon; font styling comes from .subsection-title */
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.friend-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.friend-card {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  padding: var(--space-4) var(--space-5);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-subtle);
}

.friend-link {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  flex: 1;
  min-width: 0;
  text-decoration: none;
  color: inherit;
  padding: var(--space-1);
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


.friend-name {
  display: block;
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.friend-meta {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

.request-actions {
  display: flex;
  gap: var(--space-1);
}



.empty-state {
  text-align: center;
  padding: var(--space-10) var(--space-9);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-wide);
}

.empty-state p {
  margin: 0 0 var(--space-3);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

.empty-hint {
  font-size: var(--text-base);
  opacity: 0.7;
}

.error-msg {
  padding: var(--space-3) var(--space-5);
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  border-radius: var(--radius-md);
  margin-top: var(--space-6);
}
</style>
