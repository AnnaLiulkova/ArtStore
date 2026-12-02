import { useState } from 'react'
import { api, money, type Category, type Product } from '../api'
import { useAuth } from '../auth'
import { Badge, confirmDialog, Empty, Field, Modal, PageHead, useLoad, useToast } from '../ui'

const emptyForm = { category_id: 0, sku: '', name: '', description: '', base_price: '', discount_price: '', is_active: true, images: [''], characteristics: [{ name: '', value: '' }] }
type Form = typeof emptyForm

export default function Products() {
  const { me } = useAuth()
  const isAdmin = me?.role === 'admin'
  const toast = useToast()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [low, setLow] = useState(false)
  const [edit, setEdit] = useState<{ id: number | null; form: Form } | null>(null)

  const cats = useLoad(() => api.get<Category[]>('/categories'))
  const { data, loading, reload } = useLoad(
    () => api.get<Product[]>(`/products?${new URLSearchParams({ ...(q && { q }), ...(cat && { category_id: cat }), ...(low && { only_low: 'true' }) })}`),
    [q, cat, low],
  )

  const open = (p?: Product) => setEdit(p ? {
    id: p.id,
    form: { category_id: p.category_id, sku: p.sku, name: p.name, description: p.description ?? '', base_price: p.base_price, discount_price: p.discount_price ?? '',
      is_active: p.is_active, images: p.images.length ? p.images : [''], characteristics: p.characteristics.length ? p.characteristics : [{ name: '', value: '' }] },
  } : { id: null, form: { ...emptyForm, category_id: cats.data?.[0]?.id ?? 0 } })

  const save = async () => {
    if (!edit) return
    const f = edit.form
    const body = {
      ...f, base_price: Number(f.base_price), discount_price: f.discount_price === '' ? null : Number(f.discount_price),
      images: f.images.filter((i) => i.trim()), characteristics: f.characteristics.filter((c) => c.name.trim() && c.value.trim()),
    }
    try {
      if (edit.id) await api.put(`/products/${edit.id}`, body); else await api.post('/products', body)
      toast.ok('Збережено'); setEdit(null); reload()
    } catch (e) { toast.err((e as Error).message) }
  }
  const toggle = async (p: Product) => { try { await api.patch(`/products/${p.id}/active`); reload() } catch (e) { toast.err((e as Error).message) } }
  const remove = async (p: Product) => {
    if (!confirmDialog(`Видалити «${p.name}»?`)) return
    try { await api.del(`/products/${p.id}`); toast.ok('Видалено'); reload() } catch (e) { toast.err((e as Error).message) }
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setEdit((s) => s && { ...s, form: { ...s.form, [k]: v } })

  return (
    <>
      <PageHead title="Товари" sub={isAdmin ? 'Каталог: створення, редагування, ціни, знижки, характеристики' : 'Перегляд каталогу (редагування — лише адміністратор)'}>
        <input placeholder="Пошук за назвою або SKU…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Усі категорії</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked={low} onChange={(e) => setLow(e.target.checked)} />Мало на складі</label>
        {isAdmin && <button className="btn" onClick={() => open()}>+ Додати товар</button>}
      </PageHead>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Фото</th><th>Назва</th><th>SKU</th><th>Категорія</th><th className="num">Залишок</th><th className="num">Ціна</th><th>Стан</th>{isAdmin && <th>Дії</th>}</tr></thead>
          <tbody>
            {data?.map((p) => (
              <tr key={p.id} style={{ opacity: p.is_active ? 1 : .55 }}>
                <td>{p.images[0] ? <img className="thumb" src={p.images[0]} alt="" /> : <div className="thumb" />}</td>
                <td><b>{p.name}</b>{p.reviews_count > 0 && <div style={{ color: 'var(--muted)', fontSize: 12 }}>★ {p.average_rating} ({p.reviews_count})</div>}</td>
                <td>{p.sku}</td><td>{p.category_name}</td>
                <td className={`num ${p.stock_quantity === 0 ? 'stock-zero' : p.stock_quantity <= 5 ? 'stock-low' : 'stock-ok'}`}>{p.stock_quantity} шт.</td>
                <td className="num">{p.discount_price ? <><b>{money(p.discount_price)}</b><span className="old">{money(p.base_price)}</span></> : <b>{money(p.base_price)}</b>}</td>
                <td>{p.is_active ? <Badge cls="ok">Активний</Badge> : <Badge>Прихований</Badge>}</td>
                {isAdmin && <td>
                  <button className="icon-btn" title={p.is_active ? 'Приховати' : 'Показати'} onClick={() => toggle(p)}>{p.is_active ? '👁️' : '🚫'}</button>
                  <button className="icon-btn" title="Редагувати" onClick={() => open(p)}>✏️</button>
                  <button className="icon-btn" title="Видалити" onClick={() => remove(p)}>🗑️</button>
                </td>}
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && data?.length === 0 && <Empty />}
      </div>

      {edit && (
        <Modal title={edit.id ? 'Редагування товару' : 'Новий товар'} onClose={() => setEdit(null)} wide>
          <div className="row">
            <Field label="Назва"><input value={edit.form.name} maxLength={50} onChange={(e) => set('name', e.target.value)} /></Field>
            <Field label="SKU (артикул)"><input value={edit.form.sku} maxLength={30} onChange={(e) => set('sku', e.target.value)} /></Field>
          </div>
          <div className="row">
            <Field label="Категорія">
              <select value={edit.form.category_id} onChange={(e) => set('category_id', Number(e.target.value))}>
                {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.parent_id ? '— ' : ''}{c.name}</option>)}
              </select>
            </Field>
            <Field label="Статус"><select value={String(edit.form.is_active)} onChange={(e) => set('is_active', e.target.value === 'true')}><option value="true">Активний</option><option value="false">Прихований</option></select></Field>
          </div>
          <div className="row">
            <Field label="Базова ціна, грн"><input type="number" min="0" step="0.01" value={edit.form.base_price} onChange={(e) => set('base_price', e.target.value)} /></Field>
            <Field label="Ціна зі знижкою, грн (необов'язково)"><input type="number" min="0" step="0.01" value={edit.form.discount_price} onChange={(e) => set('discount_price', e.target.value)} /></Field>
          </div>
          <Field label="Опис"><textarea rows={3} value={edit.form.description} onChange={(e) => set('description', e.target.value)} /></Field>
          <Field label="Фото (URL, перше — головне)">
            {edit.form.images.map((u, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                <input value={u} placeholder="https://…" onChange={(e) => set('images', edit.form.images.map((x, j) => (j === i ? e.target.value : x)))} />
                <button className="icon-btn" type="button" onClick={() => set('images', edit.form.images.filter((_, j) => j !== i))}>✖</button>
              </div>
            ))}
            <button className="btn ghost sm" type="button" onClick={() => set('images', [...edit.form.images, ''])}>+ фото</button>
          </Field>
          <Field label="Характеристики">
            {edit.form.characteristics.map((c, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                <input placeholder="Назва (Розмір)" maxLength={40} value={c.name} onChange={(e) => set('characteristics', edit.form.characteristics.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <input placeholder="Значення (50×70)" maxLength={20} value={c.value} onChange={(e) => set('characteristics', edit.form.characteristics.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                <button className="icon-btn" type="button" onClick={() => set('characteristics', edit.form.characteristics.filter((_, j) => j !== i))}>✖</button>
              </div>
            ))}
            <button className="btn ghost sm" type="button" onClick={() => set('characteristics', [...edit.form.characteristics, { name: '', value: '' }])}>+ характеристика</button>
          </Field>
          <p style={{ color: 'var(--muted)', fontSize: 12 }}>Залишок змінюється лише через «Надходження», «Склад» та замовлення — не вручну в картці товару.</p>
          <div className="modal-actions"><button className="btn ghost" onClick={() => setEdit(null)}>Скасувати</button><button className="btn" onClick={save}>Зберегти</button></div>
        </Modal>
      )}
    </>
  )
}
