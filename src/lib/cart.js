import { buildCartKey, formatOptionsSummary, getProductPriceQuote } from './productOptions.js'
import {
  fromPiastres,
  isFiniteMoneyNumber,
  multiplyMoneyByQuantity,
  normalizeQuantity,
  sumMoney,
  toPiastres,
} from './money.js'

function roundMoney(value) {
  const p = toPiastres(value)
  return p == null ? null : fromPiastres(p)
}

export function getCartLineTotals(item) {
  const unitPrice = roundMoney(item?.unitPrice)
  const quantity = normalizeQuantity(item?.quantity)
  const subtotal =
    unitPrice == null ? 0 : (multiplyMoneyByQuantity(unitPrice, quantity) ?? 0)
  return { unitPrice: unitPrice ?? 0, quantity, subtotal }
}

export function computeCartSummary(items) {
  const safeItems = Array.isArray(items) ? items : []
  const normalizedItems = safeItems.map((item) => {
    const totals = getCartLineTotals(item)
    return { ...item, ...totals }
  })
  const itemCount = normalizedItems.reduce(
    (total, item) => total + item.quantity,
    0,
  )
  const total = sumMoney(normalizedItems.map((item) => item.subtotal)) ?? 0
  return { items: normalizedItems, itemCount, total }
}

export function createCartLine(product, priceQuote, categoryLabel) {
  if (!product || !priceQuote?.isValid || !isFiniteMoneyNumber(priceQuote.price)) {
    return null
  }
  const selectedOptions = (priceQuote.selectedOptions || []).map((option) => ({
    ...option,
  }))
  const unitPrice = roundMoney(priceQuote.price)
  if (unitPrice == null) return null

  return {
    key: buildCartKey(product.id, selectedOptions),
    productId: product.id,
    name: product.name,
    category: product.category,
    categoryLabel: categoryLabel || '',
    options: selectedOptions,
    unitPrice,
    quantity: 1,
    subtotal: unitPrice,
  }
}

export function addCartLine(items, line) {
  if (!line) return computeCartSummary(items).items
  const base = computeCartSummary(items).items
  const existingItem = base.find((item) => item.key === line.key)

  if (!existingItem) {
    return computeCartSummary([...base, line]).items
  }

  return computeCartSummary(
    base.map((item) =>
      item.key === line.key ? { ...item, quantity: item.quantity + 1 } : item,
    ),
  ).items
}

export function updateCartLineQuantity(items, key, quantity) {
  const qty = normalizeQuantity(quantity)
  const base = computeCartSummary(items).items
  if (qty <= 0) {
    return computeCartSummary(base.filter((item) => item.key !== key)).items
  }

  return computeCartSummary(
    base.map((item) => (item.key === key ? { ...item, quantity: qty } : item)),
  ).items
}

export function getCartLineLabel(item) {
  const optionsSummary = formatOptionsSummary(item?.options || [])
  return optionsSummary ? `${item.name} (${optionsSummary})` : (item?.name || '')
}

export function getCartCount(items) {
  return computeCartSummary(items).itemCount
}

export function getCartTotal(items) {
  return computeCartSummary(items).total
}

function selectionsFromCartOptions(options) {
  const selections = {}
  for (const opt of Array.isArray(options) ? options : []) {
    if (opt?.groupId && opt?.valueId) selections[opt.groupId] = opt.valueId
  }
  return selections
}

function moneyEqual(a, b) {
  const pa = toPiastres(a)
  const pb = toPiastres(b)
  return pa != null && pb != null && pa === pb
}

export function revalidateCartItems(items, menuProducts) {
  const safeItems = Array.isArray(items) ? items : []
  const products = Array.isArray(menuProducts) ? menuProducts : []
  const byId = new Map(products.map((p) => [p.id, p]))
  const validatedItems = []
  const issues = []
  let changed = false

  for (const item of safeItems) {
    const quantity = normalizeQuantity(item?.quantity)
    if (quantity <= 0) {
      issues.push({ type: 'invalid-quantity', item })
      changed = true
      continue
    }

    const product = byId.get(item?.productId)
    if (!product || product.isOrderable === false) {
      issues.push({ type: 'unavailable', item, product })
      changed = true
      continue
    }

    const selections = selectionsFromCartOptions(item?.options)
    // Ensure selected option values are still present in the fresh public menu (unavailable values are filtered out)
    const freshGroups = Array.isArray(product.options) ? product.options : []
    let optionMissing = false
    for (const opt of Array.isArray(item?.options) ? item.options : []) {
      const group = freshGroups.find((g) => g.id === opt.groupId)
      const value = group?.values?.find((v) => v.id === opt.valueId)
      if (!group || !value) {
        issues.push({ type: 'option-unavailable', item, product, option: opt })
        optionMissing = true
      }
    }
    if (optionMissing) { changed = true; continue }

    const quote = getProductPriceQuote(product, selections)
    if (!quote.isValid || !isFiniteMoneyNumber(quote.price)) {
      issues.push({ type: 'invalid-price', item, product, message: quote.message })
      changed = true
      continue
    }

    const freshUnitPrice = roundMoney(quote.price)
    const freshOptions = (quote.selectedOptions || []).map((o) => ({ ...o }))
    const freshKey = buildCartKey(product.id, freshOptions)
    const oldUnitPrice = roundMoney(item?.unitPrice)
    const oldSubtotal = roundMoney(item?.subtotal)
    const freshSubtotal = multiplyMoneyByQuantity(freshUnitPrice, quantity)

    if (!moneyEqual(oldUnitPrice, freshUnitPrice) || !moneyEqual(oldSubtotal, freshSubtotal) || item?.key !== freshKey || item?.name !== product.name) {
      changed = true
    }

    validatedItems.push({
      key: freshKey,
      productId: product.id,
      name: product.name,
      category: product.category,
      categoryLabel: product.categoryLabel || item?.categoryLabel || '',
      options: freshOptions,
      unitPrice: freshUnitPrice ?? 0,
      quantity,
      subtotal: freshSubtotal ?? 0,
    })
  }

  // Merge lines that collapse to same key (should be rare; keep deterministic)
  const merged = []
  for (const line of validatedItems) {
    const existing = merged.find((m) => m.key === line.key)
    if (!existing) { merged.push({ ...line }); continue }
    existing.quantity = normalizeQuantity(existing.quantity + line.quantity)
    existing.subtotal = multiplyMoneyByQuantity(existing.unitPrice, existing.quantity) ?? 0
    changed = true
  }

  const summary = computeCartSummary(merged)
  const oldSummary = computeCartSummary(safeItems)
  if (!moneyEqual(oldSummary.total, summary.total) || oldSummary.itemCount !== summary.itemCount) changed = true

  return {
    ok: issues.length === 0,
    changed,
    issues,
    items: summary.items,
    total: summary.total,
    itemCount: summary.itemCount,
  }
}
