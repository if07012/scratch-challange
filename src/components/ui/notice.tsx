'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ToastMessage = { type: 'success' | 'error'; message: string }

type ConfirmRequest = { message: string; confirmLabel: string; onConfirm: () => void }

export function useNotice() {
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null)

  // Auto-dismiss so a notice never blocks the admin from working.
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(timer)
  }, [toast])

  const notify = useCallback((message: string, type: ToastMessage['type'] = 'success') => setToast({ type, message }), [])
  const askConfirm = useCallback((message: string, onConfirm: () => void, confirmLabel = 'Hapus') => {
    setConfirmRequest({ message, onConfirm, confirmLabel })
  }, [])
  const dismissConfirm = useCallback(() => setConfirmRequest(null), [])

  return { toast, notify, confirmRequest, askConfirm, dismissConfirm }
}

export function NoticeHost({
  toast,
  confirmRequest,
  onDismissConfirm,
}: {
  toast: ToastMessage | null
  confirmRequest: ConfirmRequest | null
  onDismissConfirm: () => void
}) {
  return (
    <>
      {toast && (
        <div
          role="status"
          className={cn(
            'fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg animate-slide-up',
            toast.type === 'success' ? 'bg-success-600' : 'bg-red-600',
          )}
        >
          {toast.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
          {toast.message}
        </div>
      )}

      {confirmRequest && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-neutral-900/40 p-4 animate-fade-in" onClick={onDismissConfirm}>
          <div
            role="alertdialog"
            aria-modal="true"
            className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl animate-scale-in"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-red-100 text-red-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h2 className="text-base font-bold text-neutral-900">Konfirmasi</h2>
            <p className="mt-1 text-sm text-neutral-600">{confirmRequest.message}</p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onDismissConfirm}
                className="rounded-xl bg-neutral-100 px-4 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-200 transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => { const action = confirmRequest.onConfirm; onDismissConfirm(); action() }}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 transition-colors shadow-sm"
              >
                {confirmRequest.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
