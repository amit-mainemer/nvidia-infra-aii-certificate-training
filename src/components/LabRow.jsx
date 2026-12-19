import { Link } from 'react-router-dom'

export const DIFF_CLASS = { Easy: 'pill-ok', Medium: 'pill-warn', Hard: 'pill-bad' }

export default function LabRow({ lab, solved }) {
  return (
    <Link to={`/labs/${lab.id}`} className={`lab-item ${solved ? 'done' : ''}`}>
      <span className="lab-ico" aria-hidden="true">{solved ? '✓' : '>_'}</span>
      <span className="lab-t">
        <b>{lab.title}</b>
        <span className="lab-goal">{lab.goal}</span>
      </span>
      <span className="lab-meta">
        <span className={`pill ${DIFF_CLASS[lab.difficulty]}`}>{lab.difficulty}</span>
        <span className="tiny dim">{solved ? 'Solved' : `${lab.minutes} min`}</span>
      </span>
    </Link>
  )
}
