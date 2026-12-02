import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { dt, money, type Product } from '../../api'
import { Badge, Field, useToast } from '../../ui'
import { shopRequest, useShop } from '../../shop/ShopContext'

interface ProductFull extends Product {
  reviews: { id: number; client: string; rating: number; comment: string | null; created_at: string }[]
}

export default function ShopProduct() {
  const { id } = useParams()
  const { addToCart, client, setShowAuth } = useShop()
  const toast = useToast()
  const [p, setP] = useState<ProductFull | null>(null)
  const [mainImg, setMainImg] = useState<string | null>(null)
  const [rating, setRating] = useState('5')
  const [comment, setComment] = useState('')

  const load = () => {
    shopRequest<ProductFull>(`/products/${id}`).then((data) => {
      setP(data)
      setMainImg((prev) => prev || data.images[0] || null)
    })
  }

  useEffect(() => {
    load()
  }, [id])

  const submitReview = async (e: FormEvent) => {
    e.preventDefault()
    if (!client) { setShowAuth(true); return }
    try {
      await shopRequest(`/products/${id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating: Number(rating), comment }),
      })
      toast.ok('Дякуємо за відгук!')
      setComment('')
      load()
    } catch (err) {
      toast.err((err as Error).message)
    }
  }

  if (!p) return <div className="empty">Завантаження…</div>

  return (
    <>
      <div style={{ marginBottom: 14 }}>
        <Link to="/shop" style={{ color: 'var(--accent)', textDecoration: 'none', fontWeight: 600 }}>← Назад до каталогу</Link>
      </div>

      <div className="card grid cols-2" style={{ gridTemplateColumns: '1fr 1.3fr', gap: 28 }}>
        <div>
          {mainImg ? <img src={mainImg} alt={p.name} style={{ width: '100%', borderRadius: 12, objectFit: 'cover' }} /> : <div style={{ aspectRatio: '1', background: '#eef1f5', borderRadius: 12 }} />}
          {p.images.length > 1 && (
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              {p.images.map((img, i) => (
                <img key={i} src={img} alt="" onClick={() => setMainImg(img)} style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, cursor: 'pointer', border: mainImg === img ? '2px solid var(--accent)' : '1px solid var(--line)' }} />
              ))}
            </div>
          )}
        </div>

        <div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Badge cls="accent">{p.category_name}</Badge>
            {p.reviews_count > 0 && <Badge cls="warn">★ {p.average_rating} ({p.reviews_count} відгуків)</Badge>}
          </div>
          <h1 style={{ margin: '10px 0 6px' }}>{p.name}</h1>
          <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 14 }}>Артикул (SKU): <b>{p.sku}</b></div>

          <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--accent)', marginBottom: 12 }}>
            {p.discount_price ? <>{money(p.discount_price)} <span className="old" style={{ display: 'inline', fontSize: 16 }}>{money(p.base_price)}</span></> : money(p.base_price)}
          </div>

<div style={{ marginBottom: 16 }}>
  {p.stock_quantity > 0 ? (
    <Badge cls="ok">В наявності</Badge>
  ) : (
    <Badge cls="bad">Немає в наявності</Badge>
  )}
</div>

          <button className="btn" disabled={p.stock_quantity === 0} onClick={() => addToCart(p)}>
            {p.stock_quantity > 0 ? 'Додати в кошик' : 'Немає в наявності'}
          </button>

          {p.description && <p style={{ marginTop: 20, lineHeight: 1.6 }}>{p.description}</p>}

          {p.characteristics.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <h3>Характеристики</h3>
              {p.characteristics.map((c, i) => (
                <div key={i} className="list-line"><span style={{ color: 'var(--muted)' }}>{c.name}</span><b>{c.value}</b></div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <h3>Відгуки покупців ({p.reviews.length})</h3>
        <form onSubmit={submitReview} style={{ marginBottom: 18, paddingBottom: 18, borderBottom: '1px solid var(--line)' }}>
          <div className="row">
            <Field label="Оцінка">
              <select value={rating} onChange={(e) => setRating(e.target.value)}>
                <option value="5">5 — Відмінно</option>
                <option value="4">4 — Добре</option>
                <option value="3">3 — Нормально</option>
                <option value="2">2 — Погано</option>
                <option value="1">1 — Жахливо</option>
              </select>
            </Field>
            <Field label="Ваш коментар">
              <input required placeholder="Поділіться враженнями від товару (доступно після покупки)" value={comment} onChange={(e) => setComment(e.target.value)} />
            </Field>
          </div>
          <button type="submit" className="btn sm">Залишити відгук</button>
        </form>

        {p.reviews.length === 0 ? <small style={{ color: 'var(--muted)' }}>Відгуків ще немає — будьте першим!</small> : p.reviews.map((r) => (
          <div key={r.id} className="list-line" style={{ alignItems: 'flex-start' }}>
            <div><b>{r.client}</b> · <span style={{ color: 'var(--warn)', fontWeight: 700 }}>★ {r.rating}</span><div style={{ marginTop: 4 }}>{r.comment}</div></div>
            <small style={{ color: 'var(--muted)' }}>{dt(r.created_at)}</small>
          </div>
        ))}
      </div>
    </>
  )
}