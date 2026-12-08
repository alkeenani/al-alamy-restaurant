import { useCallback, useEffect, useRef, useState } from 'react'
import CartDrawer from '../components/cart/CartDrawer.jsx'
import ToastViewport from '../components/common/ToastViewport.jsx'
import Footer from '../components/layout/Footer.jsx'
import Header from '../components/layout/Header.jsx'
import Hero from '../components/layout/Hero.jsx'
import MenuSection from '../components/menu/MenuSection.jsx'
import { useToasts } from '../hooks/useToasts.js'
import {
  addCartLine,
  computeCartSummary,
  createCartLine,
  getCartLineLabel,
  updateCartLineQuantity,
} from '../lib/cart.js'
import { formatOptionsSummary } from '../lib/productOptions.js'
import {
  DEFAULT_CLOSED_MESSAGE,
  fetchRestaurantSettings,
  subscribeRestaurantSettings,
} from '../lib/restaurantSettings.js'

function Home() {
  const [cartItems, setCartItems] = useState([])
  const [isCartOpen, setIsCartOpen] = useState(false)
  const cartTriggerRef = useRef(null)
  const { toasts, showToast } = useToasts()
  const [restaurantStatus, setRestaurantStatus] = useState({
    state: 'loading', // loading | open | closed | unknown
    closedMessage: DEFAULT_CLOSED_MESSAGE,
  })

  const cartSummary = computeCartSummary(cartItems)
  const cartCount = cartSummary.itemCount
  const cartTotal = cartSummary.total
  const isAcceptingOrders = restaurantStatus.state === 'open'
  const isOrderingClosed = restaurantStatus.state === 'closed'

  const loadRestaurantStatus = useCallback(async ({ silent = false } = {}) => {
    const { data, error } = await fetchRestaurantSettings()
    if (error || !data) {
      // Fail closed for ordering: never treat unknown status as open.
      setRestaurantStatus((current) => ({
        state: 'unknown',
        closedMessage: current.closedMessage || DEFAULT_CLOSED_MESSAGE,
      }))
      if (!silent) showToast('تعذر التحقق من حالة المطعم الآن. لن يتم قبول الطلبات مؤقتًا.', 'error')
      return { data: null, error: error || new Error('Missing settings') }
    }
    setRestaurantStatus({
      state: data.acceptingOrders ? 'open' : 'closed',
      closedMessage: data.closedMessage || DEFAULT_CLOSED_MESSAGE,
    })
    return { data, error: null }
  }, [showToast])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await fetchRestaurantSettings()
      if (cancelled) return
      if (error || !data) {
        setRestaurantStatus((current) => ({
          state: 'unknown',
          closedMessage: current.closedMessage || DEFAULT_CLOSED_MESSAGE,
        }))
        return
      }
      setRestaurantStatus({
        state: data.acceptingOrders ? 'open' : 'closed',
        closedMessage: data.closedMessage || DEFAULT_CLOSED_MESSAGE,
      })
    })()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    function handleFocus() { void loadRestaurantStatus({ silent: true }) }
    function handleVisibility() {
      if (document.visibilityState === 'visible') void loadRestaurantStatus({ silent: true })
    }
    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('focus', handleFocus)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [loadRestaurantStatus])

  useEffect(() => {
    const unsubscribe = subscribeRestaurantSettings((next) => {
      setRestaurantStatus({
        state: next.acceptingOrders ? 'open' : 'closed',
        closedMessage: next.closedMessage || DEFAULT_CLOSED_MESSAGE,
      })
    })
    // If realtime isn't enabled/available, focus refresh above keeps status consistent.
    return unsubscribe
  }, [])

  function notifyOrderingUnavailable() {
    if (isOrderingClosed) {
      showToast(restaurantStatus.closedMessage || DEFAULT_CLOSED_MESSAGE, 'error')
      return
    }
    showToast('تعذر التحقق من حالة المطعم الآن. يرجى المحاولة بعد لحظات.', 'error')
    void loadRestaurantStatus({ silent: true })
  }

  function handleAddToCart(product, priceQuote) {
    if (!isAcceptingOrders) {
      notifyOrderingUnavailable()
      return
    }
    if (!priceQuote.isValid) return

    const line = createCartLine(
      product,
      priceQuote,
      product.categoryLabel || '',
    )
    if (!line) return

    setCartItems((items) => addCartLine(items, line))

    const optionsSummary = formatOptionsSummary(line.options)
    const itemLabel =
      optionsSummary ? `${product.name} (${optionsSummary})` : product.name

    showToast(`تمت إضافة ${itemLabel} إلى السلة.`, 'success')
  }

  function handleIncreaseQuantity(key) {
    const item = cartSummary.items.find((cartItem) => cartItem.key === key)

    if (!item) return
    if (!isAcceptingOrders) {
      notifyOrderingUnavailable()
      return
    }

    setCartItems((items) =>
      updateCartLineQuantity(items, key, item.quantity + 1),
    )
    showToast(`تم زيادة كمية ${getCartLineLabel(item)}.`, 'info')
  }

  function handleDecreaseQuantity(key) {
    const item = cartSummary.items.find((cartItem) => cartItem.key === key)

    if (!item) return

    const nextQuantity = item.quantity - 1
    setCartItems((items) => updateCartLineQuantity(items, key, nextQuantity))

    if (nextQuantity === 0) {
      showToast(`تم حذف ${getCartLineLabel(item)} من السلة.`, 'info')
      return
    }

    showToast(`تم تقليل كمية ${getCartLineLabel(item)}.`, 'info')
  }

  function handleRemoveItem(key) {
    const item = cartSummary.items.find((cartItem) => cartItem.key === key)

    if (!item) return

    setCartItems((items) => items.filter((cartItem) => cartItem.key !== key))
    showToast(`تم حذف ${getCartLineLabel(item)} من السلة.`, 'success')
  }

  function handleReplaceCart(nextItems) {
    setCartItems(Array.isArray(nextItems) ? nextItems : [])
  }

  function handleClearCart() {
    if (cartSummary.items.length === 0) return

    setCartItems([])
    showToast('تم تفريغ السلة.', 'info')
  }

  function handleBrowseMenu() {
    setIsCartOpen(false)
    window.setTimeout(() => {
      document
        .getElementById('menu')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
  }

  return (
    <>
      <a className="skip-link" href="#menu">
        تخطي إلى القائمة
      </a>
      <Header
        cartCount={cartCount}
        isCartOpen={isCartOpen}
        cartTriggerRef={cartTriggerRef}
        onOpenCart={() => setIsCartOpen(true)}
        restaurantStatus={restaurantStatus}
      />
      <main>
        <Hero />
        <MenuSection
          cartItems={cartSummary.items}
          onAddToCart={handleAddToCart}
          onIncreaseQuantity={handleIncreaseQuantity}
          onDecreaseQuantity={handleDecreaseQuantity}
          restaurantStatus={restaurantStatus}
        />
      </main>
      <Footer />
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cartSummary.items}
        itemCount={cartCount}
        total={cartTotal}
        onIncrease={handleIncreaseQuantity}
        onDecrease={handleDecreaseQuantity}
        onRemove={handleRemoveItem}
        onReplaceCart={handleReplaceCart}
        onClearCart={handleClearCart}
        onBrowseMenu={handleBrowseMenu}
        showToast={showToast}
        returnFocusRef={cartTriggerRef}
        restaurantStatus={restaurantStatus}
        refreshRestaurantStatus={loadRestaurantStatus}
      />
      <ToastViewport toasts={toasts} />
    </>
  )
}

export default Home

