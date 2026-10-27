/**
 * A browser visibility gate. Its action set must be resolved by an authoritative server boundary;
 * it never authorizes or executes a workflow action by itself.
 *
 * @param {string} action
 * @param {ReadonlySet<string> | undefined} authoritativeActions
 * @returns {boolean}
 */
export function canUseAuthoritativeAction(action, authoritativeActions) {
  return authoritativeActions?.has(action) === true;
}
