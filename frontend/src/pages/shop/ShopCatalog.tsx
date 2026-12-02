import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { money, type Product } from '../../api'
import { Badge, Empty } from '../../ui'
import { shopRequest, useShop } from '../../shop/ShopContext'

interface ShopProduct extends Product {
  bonus_points?: number
}

interface CatNode { id: number; name: string; children: { id: number; name: string }[] }

export default function ShopCatalog() {
  const { addToCart, cart } = useShop()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [categories, setCategories] = useState<CatNode[]>([])
  const [products, setProducts] = useState<ShopProduct[]>([])
  const [loading, setLoading] = useState(true)

  const [q, setQ] = useState('')
  const [selectedCatId, setSelectedCatId] = useState<string>(searchParams.get('category_id') || '')
  const [priceMin, setPriceMin] = useState('')
  const [priceMax, setPriceMax] = useState('')
  const [sort, setSort] = useState('popular')
  const [inStock, setInStock] = useState(false)
  const [outOfStock, setOutOfStock] = useState(false)
  const [onlyDiscount, setOnlyDiscount] = useState(false)

  useEffect(() => {
    shopRequest<{ categories: CatNode[] }>('/home').then((d) => setCategories(d.categories)).catch(() => {})
  }, [])

  useEffect(() => {
    const paramCat = searchParams.get('category_id') || ''
    setSelectedCatId(paramCat)
  }, [searchParams])

  useEffect(() => {
    setLoading(true)
    const params = new URLSearchParams({ sort })
    if (q.trim()) params.set('q', q.trim())
    if (selectedCatId) params.set('category_id', selectedCatId)
    if (priceMin) params.set('price_min', priceMin)
    if (priceMax) params.set('price_max', priceMax)
    if (inStock) params.set('in_stock', 'true')
    if (outOfStock) params.set('out_of_stock', 'true')
    if (onlyDiscount) params.set('only_discount', 'true')

    shopRequest<ShopProduct[]>(`/products?${params.toString()}`)
      .then(setProducts)
      .finally(() => setLoading(false))
  }, [q, selectedCatId, priceMin, priceMax, sort, inStock, outOfStock, onlyDiscount])

  const pickCategory = (idStr: string) => {
    setSelectedCatId(idStr)
    if (idStr) setSearchParams({ category_id: idStr })
    else setSearchParams({})
  }

  const resetAll = () => {
    setQ(''); setPriceMin(''); setPriceMax(''); setSort('popular')
    setInStock(false); setOutOfStock(false); setOnlyDiscount(false)
    pickCategory('')
  }

  return (
    <>
      <div className="chips" style={{ marginBottom: 16 }}>
        <span
          className="chip"
          style={{ cursor: 'pointer', background: selectedCatId === '' ? 'var(--accent)' : undefined, color: selectedCatId === '' ? '#fff' : undefined }}
          onClick={() => pickCategory('')}
        >
          Усі категорії
        </span>
        {categories.map((c) => (
          <span
            key={c.id}
            className="chip"
            style={{ cursor: 'pointer', background: selectedCatId === String(c.id) ? 'var(--accent)' : undefined, color: selectedCatId === String(c.id) ? '#fff' : undefined }}
            onClick={() => pickCategory(String(c.id))}
          >
            {c.name}
          </span>
        ))}
      </div>

      <div className="grid cols-2" style={{ gridTemplateColumns: '260px 1fr', alignItems: 'start', gap: 20 }}>
        <aside className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>Класифікація та фільтри</h3>
            <button type="button" className="btn ghost sm" onClick={resetAll}>Скинути</button>
          </div>

          <div>
            <small style={{ color: 'var(--muted)', fontWeight: 600 }}>Швидкий перехід за підкатегорією</small>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
              {categories.map((c) => (
                <div key={c.id}>
                  <div
                    onClick={() => pickCategory(String(c.id))}
                    style={{ fontWeight: 700, cursor: 'pointer', color: selectedCatId === String(c.id) ? 'var(--accent)' : 'var(--ink)', fontSize: 13 }}
                  >
                    {c.name}
                  </div>
                  {c.children.map((ch) => (
                    <div
                      key={ch.id}
                      onClick={() => pickCategory(String(ch.id))}
                      style={{ paddingLeft: 12, paddingTop: 3, cursor: 'pointer', fontSize: 13, color: selectedCatId === String(ch.id) ? 'var(--accent)' : 'var(--muted)', fontWeight: selectedCatId === String(ch.id) ? 700 : 400 }}
                    >
                      ↳ {ch.name}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div>
            <small style={{ color: 'var(--muted)', fontWeight: 600 }}>Ціна, грн</small>
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <input type="number" min="0" placeholder="Від" value={priceMin} onChange={(e) => setPriceMin(e.target.value)} />
              <input type="number" min="0" placeholder="До" value={priceMax} onChange={(e) => setPriceMax(e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <small style={{ color: 'var(--muted)', fontWeight: 600 }}>Наявність та акції</small>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={inStock} onChange={(e) => setInStock(e.target.checked)} />
              В наявності
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={outOfStock} onChange={(e) => setOutOfStock(e.target.checked)} />
              Немає в наявності
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={onlyDiscount} onChange={(e) => setOnlyDiscount(e.target.checked)} />
              Зі знижкою
            </label>
          </div>
        </aside>

        <div>
          <div className="card" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <input style={{ maxWidth: 300 }} placeholder="Пошук за назвою або артикулом (SKU)…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <small style={{ color: 'var(--muted)' }}>Знайдено: <b>{products.length}</b></small>
              <select style={{ width: 190 }} value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="popular">За популярністю</option>
                <option value="newest">Спочатку нові</option>
                <option value="price_asc">Спочатку дешевші</option>
                <option value="price_desc">Спочатку дорожчі</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="empty">Завантаження товарів…</div>
          ) : products.length === 0 ? (
            <Empty text="Товарів за обраними фільтрами не знайдено" />
          ) : (
            <div className="products-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))' }}>
              {products.map((p) => {
                const inCart = cart.find((c) => c.product_id === p.id)?.quantity ?? 0
                return (
                  <div key={p.id} className="pcard" style={{ display: 'flex', flexDirection: 'column' }}>
                    <Link to={`/shop/product/${p.id}`} style={{ textDecoration: 'none', color: 'inherit', position: 'relative' }}>
                      {p.images[0] ? <img src={p.images[0]} alt={p.name} /> : <div style={{ aspectRatio: '1', background: '#eef1f5' }} />}
                      <span style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(28,36,48,.78)', color: '#fff', fontSize: 10, padding: '2px 6px', borderRadius: 6 }}>
                        {p.sku}
                      </span>
                    </Link>
                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                        {p.discount_price ? <span className="tag">−{Math.round((1 - Number(p.discount_price) / Number(p.base_price)) * 100)}%</span> : <span />}
                        {p.bonus_points ? <Badge cls="ok">+{p.bonus_points} бонусів</Badge> : null}
                      </div>

                      <Link to={`/shop/product/${p.id}`} style={{ textDecoration: 'none', color: 'inherit', marginTop: 6 }}>
                        <b>{p.name}</b>
                      </Link>

                      <small style={{ color: p.stock_quantity > 0 ? 'var(--ok)' : 'var(--bad)', fontWeight: 600 }}>
  {p.stock_quantity > 0 ? 'В наявності' : 'Немає в наявності'}
</small>

                      <div className="price" style={{ marginTop: 'auto', paddingTop: 8 }}>
                        {p.discount_price ? <>{money(p.discount_price)} <span className="old" style={{ display: 'inline' }}>{money(p.base_price)}</span></> : money(p.base_price)}
                      </div>

                      <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                        <button className="btn sm" style={{ flex: 1 }} disabled={p.stock_quantity === 0} onClick={() => addToCart(p)}>
                          {p.stock_quantity > 0 ? 'В кошик' : 'Немає'}
                        </button>
                        {inCart > 0 && (
                          <button type="button" className="btn ghost sm" onClick={() => navigate('/shop/cart')}>
                            Кошик ({inCart})
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}