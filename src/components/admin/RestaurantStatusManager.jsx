import { useEffect, useState } from 'react'
import {
  DEFAULT_CLOSED_MESSAGE,
  fetchRestaurantSettings,
  updateRestaurantSettings,
} from '../../lib/restaurantSettings.js'

export default function RestaurantStatusManager({ showToast }) {
  const [confirmed, setConfirmed] = useState(null) // { acceptingOrders, closedMessage } | null
  const [draftAcceptingOrders, setDraftAcceptingOrders] = useState(true)
  const [draftClosedMessage, setDraftClosedMessage] = useState(DEFAULT_CLOSED_MESSAGE)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [refreshError, setRefreshError] = useState('')

  function applyConfirmed(data) {
    setConfirmed({ acceptingOrders: data.acceptingOrders, closedMessage: data.closedMessage || DEFAULT_CLOSED_MESSAGE })
    setDraftAcceptingOrders(data.acceptingOrders)
    setDraftClosedMessage(data.closedMessage || DEFAULT_CLOSED_MESSAGE)
  }

  async function load({ isRefresh = false } = {}) {
    if (isRefresh) {
      setRefreshError('')
    } else {
      setLoadError('')
    }
    setLoading(true)
    const { data, error } = await fetchRestaurantSettings()
    setLoading(false)

    if (error || !data) {
      if (isRefresh && confirmed) {
        setRefreshError('تعذر تحديث حالة المطعم الآن. تظهر آخر حالة مؤكدة من الخادم.')
      } else {
        setLoadError('تعذر التحقق من حالة المطعم.')
        // Keep confirmed null on initial failure; never imply open.
      }
      return
    }

    setLoadError('')
    setRefreshError('')
    applyConfirmed(data)
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      const { data, error } = await fetchRestaurantSettings()
      if (cancelled) return
      setLoading(false)
      if (error || !data) {
        setLoadError('تعذر التحقق من حالة المطعم.')
        return
      }
      setLoadError('')
      applyConfirmed(data)
    })()
    return () => { cancelled = true }
  }, [])

  async function save() {
    if (!confirmed) return
    const message = draftClosedMessage.trim() || DEFAULT_CLOSED_MESSAGE
    setSaving(true)
    setLoadError('')
    const { data, error } = await updateRestaurantSettings({
      acceptingOrders: draftAcceptingOrders,
      closedMessage: message,
    })
    setSaving(false)

    if (error || !data) {
      const msg = error?.code === '42501'
        ? 'ليست لديك صلاحية لتغيير حالة المطعم.'
        : 'تعذر حفظ حالة المطعم. حاول مرة أخرى.'
      setRefreshError(msg)
      showToast(msg, 'error')
      return
    }

    // Use returned server row as the confirmed state.
    applyConfirmed(data)
    setRefreshError('')
    showToast(
      data.acceptingOrders
        ? 'تم فتح المطعم لاستقبال الطلبات.'
        : 'تم إغلاق المطعم مؤقتًا. لن يتم قبول طلبات جديدة.',
      'success',
    )
  }

  const hasConfirmed = !!confirmed
  const statusLabel = hasConfirmed
    ? (draftAcceptingOrders ? 'مفتوح' : 'مغلق')
    : 'غير معروف'
  const statusClass = !hasConfirmed
    ? 'admin-status-badge--unknown'
    : (draftAcceptingOrders ? 'admin-status-badge--open' : 'admin-status-badge--closed')

  return (
    <section className="admin-card admin-status-card" aria-labelledby="restaurant-status-title">
      <div className="admin-status-card__head">
        <div>
          <p className="admin-help" style={{ margin: 0 }}>إعداد يدوي من لوحة الإدارة</p>
          <h3 id="restaurant-status-title" className="admin-subsection-title" style={{ margin: '.2rem 0 0' }}>
            حالة استقبال الطلبات
          </h3>
        </div>
        <span className={`admin-status-badge ${statusClass}`}>
          <span className="admin-status-badge__dot" aria-hidden="true" />
          {statusLabel}
        </span>
      </div>

      {loading ? (
        <p className="admin-help" role="status">جارٍ تحميل حالة المطعم...</p>
      ) : null}

      {!loading && !hasConfirmed && loadError ? (
        <div className="admin-status-card__error" role="alert">
          <p className="admin-error-text" style={{ margin: 0 }}>{loadError}</p>
          <p className="admin-help" style={{ margin: '.35rem 0 0' }}>
            لا يمكن عرض أو تغيير حالة الاستقبال قبل التحقق من الحالة الفعلية من الخادم.
          </p>
          <div className="admin-inline" style={{ marginTop: '.75rem' }}>
            <button type="button" className="admin-btn admin-btn--primary" onClick={() => load({ isRefresh: false })} disabled={loading}>
              إعادة المحاولة
            </button>
          </div>
        </div>
      ) : null}

      {!loading && hasConfirmed ? (
        <>
          <p className="admin-status-card__summary">
            {confirmed.acceptingOrders
              ? 'الحالة المؤكدة من الخادم: المطعم مفتوح ويستقبل الطلبات.'
              : 'الحالة المؤكدة من الخادم: المطعم مغلق حاليًا ولا يستقبل طلبات.'}
          </p>

          {refreshError ? (
            <p className="admin-error-text" role="status" style={{ marginBottom: '.75rem' }}>{refreshError}</p>
          ) : null}

          <div className="admin-status-card__actions" role="group" aria-label="تغيير حالة المطعم">
            <button
              type="button"
              className={`admin-btn ${draftAcceptingOrders ? 'admin-btn--primary' : ''}`}
              onClick={() => setDraftAcceptingOrders(true)}
              disabled={saving || loading || !hasConfirmed}
              aria-pressed={draftAcceptingOrders}
            >
              فتح المطعم
            </button>
            <button
              type="button"
              className={`admin-btn ${!draftAcceptingOrders ? 'admin-btn--danger-solid' : ''}`}
              onClick={() => setDraftAcceptingOrders(false)}
              disabled={saving || loading || !hasConfirmed}
              aria-pressed={!draftAcceptingOrders}
            >
              إغلاق المطعم
            </button>
          </div>

          <div className="admin-field" style={{ marginTop: '.75rem' }}>
            <label htmlFor="closed-message">رسالة الإغلاق (تظهر للعملاء)</label>
            <textarea
              id="closed-message"
              className="admin-textarea"
              rows="3"
              value={draftClosedMessage}
              onChange={(e) => setDraftClosedMessage(e.target.value)}
              placeholder={DEFAULT_CLOSED_MESSAGE}
              disabled={saving || loading || !hasConfirmed}
            />
            <span className="admin-help">ستظهر هذه الرسالة عندما يكون المطعم مغلقًا. لا يتم فتح/إغلاق المطعم تلقائيًا.</span>
          </div>

          <div className="admin-inline" style={{ marginTop: '.75rem' }}>
            <button type="button" className="admin-btn admin-btn--primary" onClick={save} disabled={saving || loading || !hasConfirmed}>
              {saving ? 'جاري الحفظ...' : 'حفظ حالة المطعم'}
            </button>
            <button type="button" className="admin-btn" onClick={() => load({ isRefresh: true })} disabled={saving || loading}>
              إعادة تحميل
            </button>
          </div>
        </>
      ) : null}
    </section>
  )
}
