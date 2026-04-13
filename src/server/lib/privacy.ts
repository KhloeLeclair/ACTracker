/**
 * Privacy enforcement for village/collection access.
 *
 * Checks the village owner's privacy setting and whether
 * the requesting user is allowed to view their data.
 */

import { drizzle } from 'drizzle-orm/d1'
import { eq, and, or } from 'drizzle-orm'
import { villages, userProfiles, friendships } from '../db/schema'

export interface PrivacyCheckResult {
  allowed: boolean
  village: { id: string; userId: string; name: string } | null
  privacy: number // 0=public, 1=friends, 2=private
  isOwner: boolean
}

/**
 * Check if a user (or anonymous visitor) is allowed to view a village's data.
 *
 * @param db D1Database binding
 * @param villageId The village being accessed
 * @param requesterId The authenticated user's ID, or null if anonymous
 */
export async function checkVillageAccess(
  db: D1Database,
  villageId: string,
  requesterId: string | null,
): Promise<PrivacyCheckResult> {
  const drizzleDb = drizzle(db)

  // Get the village and its owner
  const [village] = await drizzleDb
    .select({
      id: villages.id,
      userId: villages.userId,
      name: villages.name,
    })
    .from(villages)
    .where(eq(villages.id, villageId))

  if (!village) {
    return { allowed: false, village: null, privacy: 0, isOwner: false }
  }

  const isOwner = requesterId === village.userId

  // Owner always has access
  if (isOwner) {
    return { allowed: true, village, privacy: 0, isOwner: true }
  }

  // Check the owner's privacy setting
  const [profile] = await drizzleDb
    .select({ privacy: userProfiles.privacy })
    .from(userProfiles)
    .where(eq(userProfiles.id, village.userId))

  const privacy = profile?.privacy ?? 0 // default to public if no profile

  if (privacy === 0) {
    // Public — anyone can view
    return { allowed: true, village, privacy, isOwner: false }
  }

  if (privacy === 1 && requesterId) {
    // Friends only — check if requester is an accepted friend
    const [friendship] = await drizzleDb
      .select()
      .from(friendships)
      .where(and(
        eq(friendships.status, 'accepted'),
        or(
          and(eq(friendships.requesterId, requesterId), eq(friendships.recipientId, village.userId)),
          and(eq(friendships.requesterId, village.userId), eq(friendships.recipientId, requesterId)),
        ),
      ))

    if (friendship) {
      return { allowed: true, village, privacy, isOwner: false }
    }
  }

  // Private, or friends-only without a friendship
  return { allowed: false, village, privacy, isOwner: false }
}
