import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { money, type Product } from '../../api'
import { Badge } from '../../ui'
import { shopRequest, useShop } from '../../shop/ShopContext'

interface ShopProduct extends Product {
  bonus_points?: number
}

interface CatNode {
  id: number
  name: string
  image_url: string | null
  children: { id: number; name: string }[]
}

interface HomeData {
  store_name: string
  categories: CatNode[]
  new_arrivals: ShopProduct[]
  discounts: ShopProduct[]
  popular: ShopProduct[]
}

export default function ShopHome() {
  const { addToCart, cart } = useShop()
  const navigate = useNavigate()
  const [data, setData] = useState<HomeData | null>(null)

  useEffect(() => {
    shopRequest<HomeData>('/home').then(setData).catch(() => {})
  }, [])

  if (!data) return <div className="empty">Завантаження вітрини…</div>

  const renderGrid = (items: ShopProduct[]) => (
    <div className="products-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
      {items.map((p) => {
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
  )

  return (
    <>
      <div className="store-hero" style={{ borderRadius: 16, marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h2>{data.store_name} — усе для художників і майстрів</h2>
          <p>Накопичуйте бонуси (5% від замовлення), оплачуйте сертифікатами та замовляйте з доставкою</p>
        </div>
        <Link to="/shop/catalog" className="btn ghost" style={{ textDecoration: 'none' }}>
          Увесь каталог →
        </Link>
      </div>

      {/* Категорії з фото та підкатегоріями */}
      <h3 style={{ marginBottom: 12 }}>Категорії та підкатегорії</h3>
      <div className="grid cols-4" style={{ marginBottom: 28 }}>
        {data.categories.map((c) => (
          <div key={c.id} className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              onClick={() => navigate(`/shop/catalog?category_id=${c.id}`)}
              style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12 }}
            >
              {c.image_url ? (
                <img src={c.image_url} alt={c.name} style={{ width: 54, height: 54, borderRadius: 10, objectFit: 'cover', background: '#eef1f5' }} />
              ) : (
                <div style={{ width: 54, height: 54, borderRadius: 10, background: 'var(--accent-soft)' }} />
              )}
              <b>{c.name}</b>
            </div>
            {c.children.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {c.children.map((ch) => (
                  <Link
                    key={ch.id}
                    to={`/shop/catalog?category_id=${ch.id}`}
                    style={{ fontSize: 12, padding: '3px 9px', borderRadius: 99, background: '#f4f6f8', color: 'var(--ink)', textDecoration: 'none' }}
                  >
                    {ch.name}
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {data.popular.length > 0 && (
        <section style={{ marginBottom: 28 }}>
          <h3 style={{ marginBottom: 12 }}>Популярні товари</h3>
          {renderGrid(data.popular)}
        </section>
      )}

      {data.discounts.length > 0 && (
        <section style={{ marginBottom: 28 }}>
          <h3 style={{ marginBottom: 12 }}>Акції та знижки</h3>
          {renderGrid(data.discounts)}
        </section>
      )}

      <section>
        <h3 style={{ marginBottom: 12 }}>Новинки каталогу</h3>
        {renderGrid(data.new_arrivals)}
      </section>
    </>
  )
}