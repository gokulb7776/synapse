/**
 * Demo user configuration.
 * Defines the fixed demo UID and read-only helper.
 */
export const DEMO_UID = process.env.DEMO_USER_ID || process.env.DEMO_UID || 'demo-user-synapse';
export const DEMO_EMAIL = 'demo@synapse.local';

/**
 * Check if the provided user ID corresponds to the demo account.
 * @param {string} userId
 * @returns {boolean}
 */
export function isDemoUser(userId) {
  return Boolean(userId && userId === DEMO_UID);
}
