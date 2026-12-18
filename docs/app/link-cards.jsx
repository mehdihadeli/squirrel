import Link from 'next/link'

export function LinkCards({ children }) {
  return <div className="sq-linkcards">{children}</div>
}

export function LinkCard({ title, href, desc }) {
  return (
    <Link href={href} className="sq-linkcard">
      <span className="sq-linkcard-title">{title}</span>
      {desc ? <span className="sq-linkcard-desc">{desc}</span> : null}
    </Link>
  )
}
