import { watchEffect, type Ref } from 'vue'

const BASE_TITLE = 'ACTracker'

/** Set the document title directly. Pass null/undefined/empty to reset. */
export function setPageTitle(title: string | null | undefined) {
  document.title = title ? `${title} - ${BASE_TITLE}` : BASE_TITLE
}

/** Reactive page title. Accepts a plain string, a ref, or a getter function.
 *  Call in setup(); the title updates automatically when the source changes. */
export function usePageTitle(
  source: string | Ref<string | null | undefined> | (() => string | null | undefined),
) {
  watchEffect(() => {
    let value: string | null | undefined
    if (typeof source === 'string') value = source
    else if (typeof source === 'function') value = source()
    else value = source.value
    setPageTitle(value)
  })
}
