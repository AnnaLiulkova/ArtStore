import { api, dt } from '../api'
import { Badge, Empty, PageHead, useLoad } from '../ui'

interface Log { id: number; created_at: string; action: string; description: string; employee: string; role: string }

export default function Logs() {
  const { data, loading, reload } = useLoad(() => api.get<Log[]>('/logs?limit=300'))
  return (
    <>
      <PageHead title="Журнал дій">
        <button className="btn ghost" onClick={reload}>Оновити</button>
      </PageHead>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Час</th><th>Працівник</th><th>Подія</th><th>Опис</th></tr></thead>
          <tbody>{data?.map((l) => (
            <tr key={l.id}><td style={{ whiteSpace: 'nowrap' }}>{dt(l.created_at)}</td><td>{l.employee} <Badge cls={l.role === 'admin' ? 'accent' : 'info'}>{l.role}</Badge></td><td><code>{l.action}</code></td><td>{l.description}</td></tr>
          ))}</tbody>
        </table>
        {!loading && data?.length === 0 && <Empty />}
      </div>
    </>
  )
}
