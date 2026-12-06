import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

export function Dialog({ title, children, onClose, returnFocus }: { title: string; children: ReactNode; onClose: () => void; returnFocus: HTMLElement | null }) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current!
    const previous = returnFocus ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    dialog.showModal()
    return () => {
      dialog.close()
      if (previous?.isConnected) previous.focus()
    }
  }, [returnFocus])

  useEffect(() => { ref.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus() }, [title])

  return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); onClose() }} onKeyDown={(event) => {
    if (event.key !== 'Tab') return
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'))
      .filter((element) => !element.matches(':disabled, [tabindex="-1"]') && element.getClientRects().length > 0)
    if (!controls.length) { event.preventDefault(); return }
    const index = controls.indexOf(document.activeElement as HTMLElement)
    const next = event.shiftKey ? (index <= 0 ? controls.length - 1 : index - 1) : (index + 1) % controls.length
    event.preventDefault()
    controls[next].focus()
  }}>
    <div className="dialog-header"><h2 id="dialog-title">{title}</h2><button type="button" className="secondary small" aria-label="Close dialog" onClick={onClose}>Close</button></div>
    {children}
  </dialog>
}
