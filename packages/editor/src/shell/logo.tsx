/** The name, with the yellow ball for its second o. */
export function Logo() {
  return (
    <span className="logo" role="img" aria-label="Knockabout">
      <span aria-hidden="true">Knockab</span>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" fill="var(--live)" stroke="var(--text)" strokeWidth="3" />
      </svg>
      <span aria-hidden="true">ut</span>
    </span>
  )
}
