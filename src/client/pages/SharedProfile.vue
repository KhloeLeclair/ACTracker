<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { share as shareApi, friends as friendsApi } from '@/lib/api'
import { authClient } from '@/lib/auth'
import { useVillageStore } from '@/stores/village'
import { CATEGORY_GROUPS, CATEGORY_LABELS } from '@shared/constants'
import type { ItemCategory } from '@shared/types'
import PatternFlag from '@/components/ui/PatternFlag.vue'
import { usePageTitle } from '@/composables/usePageTitle'
import { MapPin, UserPlus, Check, Clock } from 'lucide-vue-next'

const route = useRoute()
const villageStore = useVillageStore()
const slug = computed(() => route.params.slug as string)

const loading = ref(true)
const error = ref<string | null>(null)
const profile = ref<any>(null)

usePageTitle(() => profile.value?.displayName ?? null)
const profileVillages = ref<any[]>([])
const progress = ref<any[]>([])

// Auth state
const currentUserId = ref<string | null>(null)
const isOwnProfile = computed(() => currentUserId.value && profile.value?.id === currentUserId.value)

// Friend request state
const friendStatus = ref<'none' | 'pending-sent' | 'pending-received' | 'accepted'>('none')
const friendRequestLoading = ref(false)

onMounted(async () => {
  // Check auth
  try {
    const session = await authClient.getSession()
    currentUserId.value = (session.data as any)?.user?.id ?? null
  } catch {
    currentUserId.value = null
  }

  // Load profile
  try {
    const data = await shareApi.get(slug.value)
    profile.value = data.profile
    profileVillages.value = data.villages
    progress.value = data.progress

    // Check friend status if logged in
    if (currentUserId.value && !isOwnProfile.value) {
      try {
        const friendsData = await friendsApi.list()
        for (const f of friendsData.friends) {
          if (f.user?.id === profile.value.id) {
            friendStatus.value = 'accepted'
            break
          }
        }
        if (friendStatus.value !== 'accepted') {
          for (const p of friendsData.pending) {
            if (p.user?.id === profile.value.id) {
              friendStatus.value = p.direction === 'outgoing' ? 'pending-sent' : 'pending-received'
              break
            }
          }
        }
      } catch {
        // Friends API failed — probably not logged in properly
      }
    }
  } catch (err: any) {
    if (err.status === 403) {
      error.value = 'This profile is private.'
    } else if (err.status === 404) {
      error.value = 'User not found.'
    } else {
      error.value = 'Failed to load profile.'
    }
  } finally {
    loading.value = false
  }
})

async function sendFriendRequest() {
  if (!slug.value) return
  friendRequestLoading.value = true
  try {
    await friendsApi.request(slug.value)
    friendStatus.value = 'pending-sent'
  } catch (err: any) {
    error.value = err.message ?? 'Failed to send friend request'
  } finally {
    friendRequestLoading.value = false
  }
}

function villageProgress(villageId: string, category: ItemCategory): number {
  const entry = progress.value.find(
    (p: any) => p.villageId === villageId && p.category === category
  )
  return entry?.count ?? 0
}
</script>

<template>
  <div class="shared-profile">
    <div v-if="loading" class="placeholder">Loading...</div>
    <div v-else-if="error" class="placeholder">{{ error }}</div>

    <template v-else-if="profile">
      <!-- Profile header -->
      <div class="profile-header">
        <img
          v-if="profile.avatarUrl"
          :src="profile.avatarUrl"
          :alt="profile.displayName"
          class="profile-avatar"
        />
        <div class="profile-header-info">
          <h1>{{ profile.displayName }}</h1>
          <span class="profile-slug">@{{ profile.shareSlug }}</span>
        </div>
        <div class="profile-actions" v-if="currentUserId && !isOwnProfile">
          <button
            v-if="friendStatus === 'none'"
            class="btn-friend"
            :disabled="friendRequestLoading"
            @click="sendFriendRequest"
          >
            <UserPlus :size="14" />
            Add Friend
          </button>
          <span v-else-if="friendStatus === 'pending-sent'" class="friend-badge pending">
            <Clock :size="14" />
            Request Sent
          </span>
          <span v-else-if="friendStatus === 'accepted'" class="friend-badge accepted">
            <Check :size="14" />
            Friends
          </span>
        </div>
      </div>

      <!-- Villages -->
      <section v-if="profileVillages.length > 0" class="profile-villages">
        <h2>Villages</h2>
        <div class="profile-village-grid">
          <RouterLink
            v-for="village in profileVillages"
            :key="village.id"
            :to="`/v/${village.id}`"
            class="profile-village-card"
          >
            <div class="pvc-header">
              <PatternFlag
                v-if="village.flagPattern"
                :pattern="village.flagPattern"
                :size="2.5"
              />
              <div>
                <h3>{{ village.name }}</h3>
                <span class="pvc-details">
                  <MapPin :size="12" />
                  {{ village.hemisphere === 'north' ? 'Northern' : 'Southern' }}
                </span>
              </div>
            </div>
          </RouterLink>
        </div>
      </section>

      <div v-else class="placeholder">
        This user hasn't created any villages yet.
      </div>
    </template>
  </div>
</template>

<style scoped>
.shared-profile {
  max-width: 72rem;
}

/* Profile header */

.profile-header {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  margin-bottom: 2rem;
}

.profile-avatar {
  width: 4.5rem;
  height: 4.5rem;
  border-radius: var(--radius-full);
  object-fit: cover;
}

.profile-header-info {
  flex: 1;
}

.profile-header-info h1 {
  font-size: 2rem;
  font-weight: 900;
  margin: 0;
}

.profile-slug {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}

.profile-actions {
  flex-shrink: 0;
}

.btn-friend {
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

.btn-friend:hover {
  transform: translateY(-1px);
  filter: brightness(1.1);
}

.btn-friend:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.friend-badge {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.8rem;
  font-weight: 700;
  padding: 0.4rem 0.75rem;
  border-radius: var(--radius-sm);
}

.friend-badge.pending {
  color: var(--accent-text-muted);
  background: color-mix(in srgb, var(--accent-text-muted) 10%, transparent);
}

.friend-badge.accepted {
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
}

/* Villages */

.profile-villages h2 {
  font-size: 1.2rem;
  font-weight: 800;
  margin: 0 0 1rem;
}

.profile-village-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: 0.75rem;
}

.profile-village-card {
  display: block;
  background: var(--accent-surface);
  border-radius: 0.7rem 0.9rem 0.8rem 1rem / 0.9rem 0.7rem 1rem 0.8rem;
  padding: 1rem;
  text-decoration: none;
  transition: background 0.15s, transform 0.1s;
}

.profile-village-card:hover {
  background: color-mix(in srgb, var(--accent-primary) 6%, var(--accent-surface));
  transform: translateY(-1px);
}

.pvc-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.pvc-header h3 {
  font-size: 1rem;
  font-weight: 800;
  margin: 0 0 0.15rem;
  color: var(--accent-text);
}

.pvc-details {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}
</style>
