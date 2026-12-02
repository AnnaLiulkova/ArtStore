import { useState } from 'react'
import { api, money, type Supplier } from '../api'
import { useAuth } from '../auth'
import { Badge, Empty, Field, Modal, PageHead, useLoad, useToast } from '../ui'

export default function Suppliers() {
  const { me } = useAuth()
  const isAdmin = me?.role === 'admin'
  const toast = useToast()
  const { data, loading, reload } = useLoad(() => api.get<Supplier[]>('/suppliers'))
  const [edit, setEdit] = useState<{ id: number | null; name: string; phone: string; is_active: boolean } | null>(null)

  const save = async () => {
    if (!edit) return
    const body = { name: edit.name, phone: edit.phone, is_active: edit.is_active }
    try {
      if (edit.id) await api.put(`/suppliers/${edit.id}`, body); else await api.post('/suppliers', body)
      toast.ok('Збережено'); setEdit(null); reload()
    } catch (e) { toast.err((e as Error).message) }
  }

  return (
    <>
      <PageHead title="Постачальники" sub="Хто постачає товар у магазин та історія закупівель">
        {isAdmin && <button className="btn" onClick={() => setEdit({ id: null, name: '', phone: '', is_active: true })}>+ Додати постачальника</button>}
      </PageHead>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Назва</th><th>Телефон</th><th className="num">Закупівель</th><th className="num">На суму</th><th>Стан</th>{isAdmin && <th>Дії</th>}</tr></thead>
          <tbody>{data?.map((s) => (
            <tr key={s.id} style={{ opacity: s.is_active ? 1 : .55 }}>
              <td><b>{s.name}</b></td><td>{s.phone}</td><td className="num">{s.purchases_count}</td><td className="num">{money(s.purchases_total)}</td>
              <td>{s.is_active ? <Badge cls="ok">Активний</Badge> : <Badge>Неактивний</Badge>}</td>
              {isAdmin && <td><button className="icon-btn" onClick={() => setEdit({ id: s.id, name: s.name, phone: s.phone, is_active: s.is_active })}>✏️</button></td>}
            </tr>
          ))}</tbody>
        </table>
        {!loading && data?.length === 0 && <Empty />}
      </div>
      {edit && (
        <Modal title={edit.id ? 'Редагування постачальника' : 'Новий постачальник'} onClose={() => setEdit(null)}>
          <Field label="Назва"><input maxLength={40} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="Телефон"><input maxLength={15} value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
          <Field label="Стан"><select value={String(edit.is_active)} onChange={(e) => setEdit({ ...edit, is_active: e.target.value === 'true' })}><option value="true">Активний</option><option value="false">Неактивний (недоступний для нових закупівель)</option></select></Field>
          <div className="modal-actions"><button className="btn ghost" onClick={() => setEdit(null)}>Скасувати</button><button className="btn" onClick={save}>Зберегти</button></div>
        </Modal>
      )}
    </>
  )
}
