import { useState } from 'react'
import { api, type Category } from '../api'
import { confirmDialog, Empty, Field, Modal, PageHead, useLoad, useToast } from '../ui'

export default function Categories() {
  const toast = useToast()
  const { data, loading, reload } = useLoad(() => api.get<Category[]>('/categories'))
  const [edit, setEdit] = useState<{ id: number | null; name: string; parent_id: string; image_url: string } | null>(null)

  const save = async () => {
    if (!edit) return
    const body = { name: edit.name, parent_id: edit.parent_id ? Number(edit.parent_id) : null, image_url: edit.image_url || null }
    try {
      if (edit.id) await api.put(`/categories/${edit.id}`, body); else await api.post('/categories', body)
      toast.ok('Збережено'); setEdit(null); reload()
    } catch (e) { toast.err((e as Error).message) }
  }
  const remove = async (c: Category) => {
    if (!confirmDialog(`Видалити категорію «${c.name}»?`)) return
    try { await api.del(`/categories/${c.id}`); toast.ok('Видалено'); reload() } catch (e) { toast.err((e as Error).message) }
  }

  const roots = data?.filter((c) => !c.parent_id) ?? []
  const rows = roots.flatMap((r) => [r, ...(data?.filter((c) => c.parent_id === r.id) ?? [])])

  return (
    <>
      <PageHead title="Категорії" sub="Багаторівневий каталог: категорії та підкатегорії">
        <button className="btn" onClick={() => setEdit({ id: null, name: '', parent_id: '', image_url: '' })}>+ Додати категорію</button>
      </PageHead>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Назва</th><th>Рівень</th><th className="num">Товарів</th><th>Дії</th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td style={{ paddingLeft: c.parent_id ? 36 : 14 }}>{c.parent_id ? '↳ ' : ''}<b>{c.name}</b></td>
                <td>{c.parent_id ? 'Підкатегорія' : 'Категорія'}</td><td className="num">{c.products_count}</td>
                <td>
                  <button className="icon-btn" onClick={() => setEdit({ id: c.id, name: c.name, parent_id: c.parent_id ? String(c.parent_id) : '', image_url: c.image_url ?? '' })}>✏️</button>
                  <button className="icon-btn" onClick={() => remove(c)}>🗑️</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && rows.length === 0 && <Empty />}
      </div>
      {edit && (
        <Modal title={edit.id ? 'Редагування категорії' : 'Нова категорія'} onClose={() => setEdit(null)}>
          <Field label="Назва"><input maxLength={30} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="Батьківська категорія">
            <select value={edit.parent_id} onChange={(e) => setEdit({ ...edit, parent_id: e.target.value })}>
              <option value="">— немає (головна категорія) —</option>
              {roots.filter((r) => r.id !== edit.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <Field label="Зображення (URL)"><input value={edit.image_url} onChange={(e) => setEdit({ ...edit, image_url: e.target.value })} /></Field>
          <div className="modal-actions"><button className="btn ghost" onClick={() => setEdit(null)}>Скасувати</button><button className="btn" onClick={save}>Зберегти</button></div>
        </Modal>
      )}
    </>
  )
}
