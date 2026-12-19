import { Link } from 'react-router-dom'
import { labs, labsForModule } from '../data/labs/index.js'
import { modules } from '../data/modules/index.js'
import { blueprint } from '../data/exam.js'
import { useProgress } from '../lib/progress.js'
import LabRow from '../components/LabRow.jsx'

export default function Labs() {
  const progress = useProgress()
  const solved = labs.filter((l) => progress.labs?.[l.id]).length

  return (
    <div className="wrap">
      <span className="eyebrow">Hands-on labs</span>
      <h1>Troubleshoot it yourself</h1>
      <p className="hero-sub">
        Each lab is a support ticket and a simulated terminal on the affected machine. Run the same commands you would use
        on a real DGX or HGX node, read the output, ignore the red herrings, and submit what you found. Outputs follow the real
        tools' formats, but every system, serial number and value is fictional.
      </p>

      <div className="card" style={{ margin: '24px 0 30px' }}>
        <div className="spread" style={{ marginBottom: 12 }}>
          <strong>{solved} / {labs.length} labs solved</strong>
          <span className="tiny dim">Type <code className="inline-code">help</code> in any lab to see its commands</span>
        </div>
        <div className="bar"><i style={{ width: `${(solved / labs.length) * 100}%` }} /></div>
      </div>

      {modules.map((m) => {
        const list = labsForModule(m.id)
        if (!list.length) return null
        const d = blueprint.find((b) => b.id === m.domain)
        return (
          <section key={m.id} style={{ marginBottom: 30 }}>
            <div className="spread" style={{ marginBottom: 12 }}>
              <h2 style={{ fontSize: '1.15rem', margin: 0 }}>
                <span style={{ color: d?.color }}>Module {m.n}</span> · {m.title}
              </h2>
              <Link className="btn btn-quiet btn-sm" to={`/module/${m.id}`}>Read the module →</Link>
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {list.map((l) => <LabRow key={l.id} lab={l} solved={!!progress.labs?.[l.id]} />)}
            </div>
          </section>
        )
      })}
    </div>
  )
}
