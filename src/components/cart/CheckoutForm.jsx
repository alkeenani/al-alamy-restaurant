import { useState } from 'react'
import { restaurantInfo } from '../../data/siteInfo.js'
import {
  buildOrderMessageText,
  buildWhatsAppUrl,
} from '../../lib/whatsapp.js'
import { fetchPublicMenu } from '../../lib/menuApi.js'
import { revalidateCartItems } from '../../lib/cart.js'
import { fetchRestaurantSettings, DEFAULT_CLOSED_MESSAGE } from '../../lib/restaurantSettings.js'
import { WhatsAppIcon } from '../common/Icons.jsx'
import './CheckoutForm.css'

const CUSTOMER_INFO_STORAGE_KEY = 'al-alamy-customer-info'
const PERSISTED_CUSTOMER_FIELDS = ['fullName', 'primaryPhone', 'secondaryPhone', 'address']

const initialForm = {
  fullName: '',
  primaryPhone: '',
  secondaryPhone: '',
  address: '',
  notes: '',
}

const phonePattern = /^01\d{9}$/

function readSavedCustomerInfo() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const raw = window.localStorage.getItem(CUSTOMER_INFO_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const safe = {}
    for (const field of PERSISTED_CUSTOMER_FIELDS) {
      const value = parsed[field]
      safe[field] = typeof value === 'string' ? value : ''
    }
    return safe
  } catch {
    return null
  }
}

function persistCustomerInfo(form) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    const data = {}
    for (const field of PERSISTED_CUSTOMER_FIELDS) {
      data[field] = typeof form[field] === 'string' ? form[field] : ''
    }
    window.localStorage.setItem(CUSTOMER_INFO_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // ignore storage errors (private mode/quota) without breaking checkout
  }
}

function validate(form) {
  const errors = {}

  if (form.fullName.trim().length < 3) {
    errors.fullName = 'من فضلك اكتب الاسم بالكامل (3 أحرف على الأقل).'
  }

  if (!form.primaryPhone.trim()) {
    errors.primaryPhone = 'رقم الموبايل الأساسي مطلوب.'
  } else if (!phonePattern.test(form.primaryPhone.trim())) {
    errors.primaryPhone = 'اكتب رقم موبايل مصري صحيح مكون من 11 رقم ويبدأ بـ 01.'
  }

  if (
    form.secondaryPhone.trim() &&
    !phonePattern.test(form.secondaryPhone.trim())
  ) {
    errors.secondaryPhone = 'اكتب رقم الموبايل الإضافي صحيح مكون من 11 رقم ويبدأ بـ 01.'
  }

  if (form.address.trim().length < 10) {
    errors.address = 'من فضلك اكتب العنوان بالتفصيل (10 أحرف على الأقل).'
  }

  return errors
}

function CheckoutForm({ items, onReplaceCart, showToast, restaurantStatus, refreshRestaurantStatus }) {
  const [form, setForm] = useState(() => ({ ...initialForm, ...(readSavedCustomerInfo() || {}) }))
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const statusState = restaurantStatus?.state || 'loading'
  const closedMessage = restaurantStatus?.closedMessage || DEFAULT_CLOSED_MESSAGE
  const orderingBlocked = statusState !== 'open'

  function handleChange(event) {
    const { name, value } = event.target

    setForm((current) => {
      const next = { ...current, [name]: value }
      if (PERSISTED_CUSTOMER_FIELDS.includes(name)) {
        persistCustomerInfo(next)
      }
      return next
    })

    if (errors[name]) {
      setErrors((current) => {
        const nextErrors = { ...current }
        delete nextErrors[name]
        return nextErrors
      })
    }

    if (status) {
      setStatus('')
    }
  }


  async function handleSubmit(event) {
    event.preventDefault()

    const nextErrors = validate(form)
    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) {
      const firstError = Object.values(nextErrors)[0]
      setStatus('')
      showToast(firstError, 'error')
      document.getElementById(Object.keys(nextErrors)[0])?.focus()
      return
    }

    setSubmitting(true)
    try {
      // Mandatory fresh status check: fail closed when unknown/unreadable.
      const statusResult = await fetchRestaurantSettings()
      if (statusResult.error || !statusResult.data) {
        const msg = 'تعذر التحقق من حالة المطعم الآن. لا يمكن إرسال الطلب قبل التأكد من فتح المطعم.'
        showToast(msg, 'error')
        setStatus(msg)
        if (typeof refreshRestaurantStatus === 'function') void refreshRestaurantStatus({ silent: true })
        return
      }
      if (statusResult.data.acceptingOrders !== true) {
        const msg = statusResult.data.closedMessage || DEFAULT_CLOSED_MESSAGE
        showToast(msg, 'error')
        setStatus(msg)
        if (typeof refreshRestaurantStatus === 'function') void refreshRestaurantStatus({ silent: true })
        return
      }

      const { data, error } = await fetchPublicMenu()
      if (error || !data) {
        showToast('تعذر التحقق من أسعار/توفر المنتجات الآن. حاول مرة أخرى.', 'error')
        setStatus('')
        return
      }

      if (!items || items.length === 0) {
        const msg = 'لا توجد عناصر في السلة. أضف منتجات قبل الإرسال.'
        showToast(msg, 'error')
        setStatus(msg)
        return
      }

      const validation = revalidateCartItems(items, data.products || [])

      if (!validation.ok || validation.changed) {
        if (typeof onReplaceCart === 'function') {
          onReplaceCart(validation.items)
        }

        const hasUnavailable = validation.issues.some((i) => i.type === 'unavailable' || i.type === 'option-unavailable' || i.type === 'invalid-price' || i.type === 'invalid-quantity')
        const hasPriceChange = validation.changed && !hasUnavailable
        const msg = hasUnavailable
          ? 'بعض المنتجات أو الخيارات لم تعد متاحة أو تغير سعرها. راجع السلة بعد التحديث ثم أعد الإرسال.'
          : hasPriceChange
            ? 'تم تحديث أسعار/تفاصيل بعض المنتجات في السلة حسب أحدث بيانات المنيو. راجع السلة ثم اضغط إرسال مرة أخرى.'
            : 'تم تحديث السلة حسب أحدث بيانات المنيو. راجع السلة ثم أعد الإرسال.'
        showToast(msg, 'error')
        setStatus(msg)
        return
      }

      // Re-check status immediately before constructing/opening WhatsApp.
      const statusBeforeOpen = await fetchRestaurantSettings()
      if (statusBeforeOpen.error || !statusBeforeOpen.data) {
        const msg = 'تعذر التحقق من حالة المطعم قبل فتح واتساب. لم يتم إرسال الطلب.'
        showToast(msg, 'error')
        setStatus(msg)
        if (typeof refreshRestaurantStatus === 'function') void refreshRestaurantStatus({ silent: true })
        return
      }
      if (statusBeforeOpen.data.acceptingOrders !== true) {
        const msg = statusBeforeOpen.data.closedMessage || DEFAULT_CLOSED_MESSAGE
        showToast(msg, 'error')
        setStatus(msg)
        if (typeof refreshRestaurantStatus === 'function') void refreshRestaurantStatus({ silent: true })
        return
      }

      const validatedItems = validation.items
      const orderMessage = buildOrderMessageText({ customer: form, items: validatedItems })
      const whatsappUrl = buildWhatsAppUrl(
        restaurantInfo.whatsappInternational,
        orderMessage,
      )

      window.open(whatsappUrl, '_blank', 'noopener,noreferrer')
      setStatus('تم تجهيز رسالة الطلب على واتساب. إذا لم تفتح النافذة الجديدة فاسمح للمتصفح بفتح النوافذ المنبثقة ثم حاول مرة أخرى.')
      showToast('تم تجهيز الطلب على واتساب.', 'success')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      className="checkout-form"
      aria-labelledby="checkout-title"
      noValidate
      onSubmit={handleSubmit}
    >
      <div className="checkout-form__heading">
        <p className="checkout-form__eyebrow">بيانات التوصيل</p>
        <h3 className="checkout-form__title" id="checkout-title">
          إكمال الطلب
        </h3>
        <p className="checkout-form__description">
          اكتب بياناتك وسنجهز رسالة الطلب على واتساب مباشرة.
        </p>
        <p className="checkout-form__saved-note">بياناتك الأساسية يتم حفظها على هذا الجهاز فقط.</p>
      </div>

      {orderingBlocked ? (
        <p className="checkout-form__closed" role="status">
          {statusState === 'loading'
            ? 'جارٍ التحقق من حالة المطعم... لا يمكن إرسال الطلب الآن.'
            : closedMessage}
        </p>
      ) : null}

      <div className="checkout-form__fields">
        <div
          className={`form-field${errors.fullName ? ' form-field--error' : ''}`}
        >
          <label htmlFor="fullName">
            الاسم بالكامل
            <span className="form-field__required" aria-hidden="true">
              *
            </span>
            <span className="visually-hidden"> مطلوب</span>
          </label>
          <input
            id="fullName"
            name="fullName"
            type="text"
            autoComplete="name"
            placeholder="اكتب اسمك بالكامل"
            value={form.fullName}
            onChange={handleChange}
            required
            aria-invalid={Boolean(errors.fullName)}
            aria-describedby={errors.fullName ? 'fullName-error' : undefined}
          />
          {errors.fullName ? (
            <p className="form-field__error" id="fullName-error" role="alert">
              {errors.fullName}
            </p>
          ) : null}
        </div>

        <div
          className={`form-field${errors.primaryPhone ? ' form-field--error' : ''}`}
        >
          <label htmlFor="primaryPhone">
            رقم الموبايل الأساسي
            <span className="form-field__required" aria-hidden="true">
              *
            </span>
            <span className="visually-hidden"> مطلوب</span>
          </label>
          <input
            id="primaryPhone"
            name="primaryPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            className="form-field__input--phone"
            placeholder="01xxxxxxxxx"
            value={form.primaryPhone}
            onChange={handleChange}
            required
            aria-invalid={Boolean(errors.primaryPhone)}
            aria-describedby={
              errors.primaryPhone ? 'primaryPhone-error' : undefined
            }
          />
          {errors.primaryPhone ? (
            <p
              className="form-field__error"
              id="primaryPhone-error"
              role="alert"
            >
              {errors.primaryPhone}
            </p>
          ) : null}
        </div>

        <div
          className={`form-field${errors.secondaryPhone ? ' form-field--error' : ''}`}
        >
          <label htmlFor="secondaryPhone">
            رقم موبايل بديل
            <span className="form-field__optional">(اختياري)</span>
          </label>
          <input
            id="secondaryPhone"
            name="secondaryPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            className="form-field__input--phone"
            placeholder="01xxxxxxxxx"
            value={form.secondaryPhone}
            onChange={handleChange}
            aria-invalid={Boolean(errors.secondaryPhone)}
            aria-describedby={
              errors.secondaryPhone ? 'secondaryPhone-error' : undefined
            }
          />
          {errors.secondaryPhone ? (
            <p
              className="form-field__error"
              id="secondaryPhone-error"
              role="alert"
            >
              {errors.secondaryPhone}
            </p>
          ) : null}
        </div>

        <div
          className={`form-field${errors.address ? ' form-field--error' : ''}`}
        >
          <label htmlFor="address">
            العنوان بالتفصيل
            <span className="form-field__required" aria-hidden="true">
              *
            </span>
            <span className="visually-hidden"> مطلوب</span>
          </label>
          <textarea
            id="address"
            name="address"
            autoComplete="street-address"
            placeholder="اكتب العنوان بالتفصيل"
            rows="3"
            value={form.address}
            onChange={handleChange}
            required
            aria-invalid={Boolean(errors.address)}
            aria-describedby={errors.address ? 'address-error' : undefined}
          />
          {errors.address ? (
            <p className="form-field__error" id="address-error" role="alert">
              {errors.address}
            </p>
          ) : null}
        </div>

        <div className="form-field">
          <label htmlFor="notes">
            ملاحظات الطلب
            <span className="form-field__optional">(اختياري)</span>
          </label>
          <textarea
            id="notes"
            name="notes"
            placeholder="أي ملاحظات خاصة زي التوابل"
            rows="2"
            value={form.notes}
            onChange={handleChange}
          />
        </div>
      </div>

      <button type="submit" className="checkout-form__submit" disabled={submitting || orderingBlocked}>
        <WhatsAppIcon size={18} />
        <span>{submitting ? 'جاري التحقق...' : orderingBlocked ? 'الطلبات مغلقة حاليًا' : 'إرسال الطلب عبر واتساب'}</span>
      </button>
      <p className="checkout-form__note">
        سيتم التحقق من حالة المطعم والأسعار والتوفر قبل فتح واتساب. لن يتم إرسال الطلب إذا كان المطعم مغلقًا.
      </p>
      {status ? (
        <p className="checkout-form__status" role="status">
          {status}
        </p>
      ) : null}
    </form>
  )
}

export default CheckoutForm

