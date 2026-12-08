import { supabase } from './supabase.js'

export const RESTAURANT_SETTINGS_ID = 'main'
export const DEFAULT_CLOSED_MESSAGE =
  'نعتذر لكم، المطعم مغلق حاليًا ولا نستقبل طلبات في الوقت الحالي. ننتظركم قريبًا ❤️'

const SETTINGS_FIELDS = 'id, accepting_orders, closed_message, updated_at'

export function normalizeRestaurantSettings(row) {
  if (!row || row.id !== RESTAURANT_SETTINGS_ID) return null
  return {
    id: row.id,
    acceptingOrders: row.accepting_orders === true,
    closedMessage:
      typeof row.closed_message === 'string' && row.closed_message.trim()
        ? row.closed_message.trim()
        : DEFAULT_CLOSED_MESSAGE,
    updatedAt: row.updated_at || null,
  }
}

export async function fetchRestaurantSettings() {
  const { data, error } = await supabase
    .from('restaurant_settings')
    .select(SETTINGS_FIELDS)
    .eq('id', RESTAURANT_SETTINGS_ID)
    .maybeSingle()

  if (error) return { data: null, error }
  if (!data) {
    return {
      data: null,
      error: { message: 'Restaurant settings record not found.', code: 'SETTINGS_NOT_FOUND' },
    }
  }
  return { data: normalizeRestaurantSettings(data), error: null }
}

export async function updateRestaurantSettings({ acceptingOrders, closedMessage }) {
  const patch = {
    accepting_orders: !!acceptingOrders,
    closed_message:
      typeof closedMessage === 'string' && closedMessage.trim()
        ? closedMessage.trim()
        : DEFAULT_CLOSED_MESSAGE,
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await supabase
    .from('restaurant_settings')
    .update(patch)
    .eq('id', RESTAURANT_SETTINGS_ID)
    .select(SETTINGS_FIELDS)
    .maybeSingle()

  if (error) return { data: null, error }
  if (!data) {
    return {
      data: null,
      error: { message: 'Restaurant settings update was not applied.', code: 'SETTINGS_UPDATE_NOT_APPLIED' },
    }
  }
  return { data: normalizeRestaurantSettings(data), error: null }
}

export function subscribeRestaurantSettings(onChange) {
  const channel = supabase
    .channel(`restaurant-settings-${RESTAURANT_SETTINGS_ID}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'restaurant_settings',
        filter: `id=eq.${RESTAURANT_SETTINGS_ID}`,
      },
      (payload) => {
        const next = normalizeRestaurantSettings(payload?.new)
        if (next) onChange(next)
      },
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}
