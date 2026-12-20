import { useEffect, useRef, type ReactNode } from "react"
import { Icon } from "./ui"

export function SitesDialog({ title, close, children, wide = false }: {
  title: string, close: () => void, children: ReactNode, wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={ref} className={"sh-popup" + (wide ? " sh-wide" : "")} aria-label={title}
    onCancel={event => {event.preventDefault(); close()}} onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="sh-inner">
      <header className="sh-top"><strong>{title}</strong>
        <button aria-label="Закрыть" onClick={close}><Icon n="x" s={20}/></button>
      </header>
      {children}
    </div>
  </dialog>
}
