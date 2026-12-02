import { useState } from 'react'
import { api, money, type Product } from '../api'
import { Badge, PageHead, useLoad } from '../ui'

interface HomeData {
  store_name: string
  categories: { id: number; name: string; children: { id: number; name: string }[] }[]
  new_arrivals: Product[]
  discounts: Product[]
  popular: Product[]
}

export default function Storefront() {
  const { data, reload } = useLoad(() => api.get<HomeData>('/shop/home'))
  const [section, setSection] = useState<'popular' | 'discounts' | 'new'>('popular')

  if (!data) return <div className="empty">Завантаження…</div>

  const list = section === 'popular' ? data.popular : section === 'discounts' ? data.discounts : data.new_arrivals

  return (
    <>
      <PageHead title="Вітрина магазину (оновлена)" sub="Попередній перегляд клієнтського магазину та швидка перевірка асортименту">
        <a href="/shop" target="_blank" rel="noreferrer" className="btn" style={{ textDecoration: 'none' }}>
          Відкрити /shop ↗
        </a>
      </PageHead>

      <div className="tabs">
        <span className={`tab ${section === 'popular' ? 'active' : ''}`} onClick={() => setSection('popular')}>Популярне ({data.popular.length})</span>
        <span className={`tab ${section === 'discounts' ? 'active' : ''}`} onClick={() => setSection('discounts')}>Акції ({data.discounts.length})</span>
        <span className={`tab ${section === 'new' ? 'active' : ''}`} onClick={() => setSection('new')}>Новинки ({data.new_arrivals.length})</span>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <h3>Категорії та підкатегорії</h3>
        <div className="chips">
          {data.categories.map((c) => (
            <span key={c.id} className="chip">
              {c.name}{c.children.length > 0 ? ` (${c.children.map((x) => x.name).join(', ')})` : ''}
            </span>
          ))}
        </div>
      </div>

      <div className="products-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))' }}>
        {list.map((p) => (
          <div key={p.id} className="pcard">
            {p.images[0] ? <img src={p.images[0]} alt={p.name} /> : <div style={{ aspectRatio: '1', background: '#eef1f5' }} />}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <small style={{ color: 'var(--muted)' }}>{p.sku}</small>
                <Badge cls="ok">{p.stock_quantity} шт.</Badge>
              </div>
              <b style={{ marginTop: 4 }}>{p.name}</b>
              <div className="price">
                {p.discount_price ? <>{money(p.discount_price)} <span className="old" style={{ display: 'inline' }}>{money(p.base_price)}</span></> : money(p.base_price)}
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}