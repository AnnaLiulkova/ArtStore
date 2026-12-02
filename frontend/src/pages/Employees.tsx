import { useState } from 'react'
import { api, d, type Me } from '../api'
import { useAuth } from '../auth'
import { Badge, Field, Modal, PageHead, useLoad, useToast } from '../ui'

interface Form { id: number | null; first_name: string; last_name: string; email: string; phone: string; password: string; role: string; is_active: boolean }
const blank: Form = { id: null, first_name: '', last_name: '', email: '', phone: '', password: '', role: 'manager', is_active: true }
const ROLE_NAME: Record<string, string> = {
  admin: 'Адміністратор',
  manager: 'Менеджер',
  accountant: 'Бухгалтер',
}
export default function Employees() {
  const { me } = useAuth()
  const toast = useToast()
  const { data, reload } = useLoad(() => api.get<Me[]>('/employees'))
  const [edit, setEdit] = useState<Form | null>(null)
  const isAdmin = me?.role === 'admin'
  const save = async () => {
    if (!edit) return
    try {
      if (edit.id) {
        await api.put(`/employees/${edit.id}`, { first_name: edit.first_name, last_name: edit.last_name, email: edit.email, phone: edit.phone, role: edit.role, is_active: edit.is_active, ...(edit.password && { password: edit.password }) })
      } else {
        await api.post('/employees', { first_name: edit.first_name, last_name: edit.last_name, email: edit.email, phone: edit.phone, role: edit.role, password: edit.password })
      }
      toast.ok('Збережено'); setEdit(null); reload()
    } catch (e) { toast.err((e as Error).message) }
  }
  const toggle = async (e: Me) => {
    try { await api.put(`/employees/${e.id}`, { is_active: !e.is_active }); reload() } catch (err) { toast.err((err as Error).message) }
  }

  return (
    <>
       <PageHead
  title="Працівники"
  sub={isAdmin ? 'Облікові записи, ролі та права доступу' : 'Довідник працівників для обліку та нарахування зарплати'}
>
  {isAdmin && <button className="btn" onClick={() => setEdit(blank)}>+ Додати працівника</button>}
</PageHead>
      <div className="table-wrap">
<thead>
  <tr>
    <th>ID</th>
    <th>Працівник</th>
    <th>Email</th>
    <th>Телефон</th>
    <th>Роль</th>
    <th>Прийнятий</th>
    <th>Стан</th>
    {isAdmin && <th>Дії</th>}
  </tr>
</thead>
<tbody>
  {data?.map((e) => (
    <tr key={e.id} style={{ opacity: e.is_active ? 1 : .55 }}>
      <td><b>#{e.id}</b></td>
      <td><b>{e.first_name} {e.last_name}</b>{e.id === me?.id && <small> (ви)</small>}</td>
      <td>{e.email}</td>
      <td>{e.phone}</td>
      <td>
        <Badge cls={e.role === 'admin' ? 'accent' : e.role === 'accountant' ? 'warn' : 'info'}>
          {e.role === 'admin' ? 'Адміністратор' : e.role === 'accountant' ? 'Бухгалтер' : 'Менеджер'}
        </Badge>
      </td>
      <td>{d(e.hired_at)}</td>
      <td>{e.is_active ? <Badge cls="ok">Активний</Badge> : <Badge cls="bad">Вимкнений</Badge>}</td>
      {isAdmin && (
        <td>
          <button className="icon-btn" title="Редагувати" onClick={() => setEdit({ id: e.id, first_name: e.first_name, last_name: e.last_name, email: e.email, phone: e.phone, password: '', role: e.role, is_active: e.is_active })}>✏️</button>
          {e.id !== me?.id && <button className="icon-btn" title={e.is_active ? 'Деактивувати' : 'Активувати'} onClick={() => toggle(e)}>{e.is_active ? '🚫' : '✅'}</button>}
        </td>
      )}
    </tr>
  ))}
</tbody>
      </div>
      {edit && (
        <Modal title={edit.id ? 'Редагування працівника' : 'Новий працівник'} onClose={() => setEdit(null)}>
          <div className="row">
            <Field label="Ім'я"><input maxLength={30} value={edit.first_name} onChange={(e) => setEdit({ ...edit, first_name: e.target.value })} /></Field>
            <Field label="Прізвище"><input maxLength={30} value={edit.last_name} onChange={(e) => setEdit({ ...edit, last_name: e.target.value })} /></Field>
          </div>
          <div className="row">
            <Field label="Email (логін)"><input type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Телефон"><input maxLength={15} value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
          </div>
          <div className="row">
            <Field label="Роль">
  <select
    value={edit.role}
    disabled={edit.id === me?.id}
    onChange={(e) => setEdit({ ...edit, role: e.target.value })}
  >
    <option value="manager">Менеджер</option>
    <option value="accountant">Бухгалтер</option>
    <option value="admin">Адміністратор</option>
  </select>
</Field>
            <Field label={edit.id ? 'Новий пароль (залиште порожнім, щоб не змінювати)' : 'Пароль (мін. 6 символів)'}><input type="password" autoComplete="new-password" value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></Field>
          </div>
          <div className="modal-actions"><button className="btn ghost" onClick={() => setEdit(null)}>Скасувати</button><button className="btn" onClick={save}>Зберегти</button></div>
        </Modal>
      )}
    </>
  )
}
