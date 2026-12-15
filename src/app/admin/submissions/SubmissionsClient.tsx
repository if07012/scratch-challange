'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { ArrowLeft, Download, Search, CheckCircle2, Clock, Trash2, ThumbsUp, ThumbsDown, X } from 'lucide-react'
import { LogoutButton } from '@/components/LogoutButton'
import { NoticeHost, useNotice } from '@/components/ui/notice'
import { cn } from '@/lib/utils'
import type { AdminSubmission, Category } from '@/lib/supabase/types'

const inputClass = 'w-full rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition'

function downloadHref(submission: AdminSubmission) {
  const url = submission.submitted_scratch_url
  if (!url) return null
  const name = submission.submitted_scratch_name || 'project.sb3'
  return url.startsWith('/api/upload?')
    ? `${url}&name=${encodeURIComponent(name)}`
    : url
}

export function SubmissionsClient({ submissions, categories }: { submissions: AdminSubmission[]; categories: Category[] }) {
  const [rows, setRows] = useState(submissions)
  const [deleting, setDeleting] = useState('')
  const [search, setSearch] = useState('')
  const [exerciseFilter, setExerciseFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [onlySubmitted, setOnlySubmitted] = useState(false)
  const [reviewFilter, setReviewFilter] = useState('all')
  const [rejecting, setRejecting] = useState<AdminSubmission | null>(null)
  const [rejectComment, setRejectComment] = useState('')
  const [rejectImage, setRejectImage] = useState<{ url: string; name: string } | null>(null)
  const [imageUploading, setImageUploading] = useState(false)
  const [savingReview, setSavingReview] = useState('')
  const { toast, notify, confirmRequest, askConfirm, dismissConfirm } = useNotice()

  const rowKey = (item: AdminSubmission) => `${item.user_id}-${item.exercise_id}`

  const patchRow = (item: AdminSubmission, patch: Partial<AdminSubmission>) => {
    setRows((current) => current.map((row) => rowKey(row) === rowKey(item) ? { ...row, ...patch } : row))
  }

  const sendAction = async (item: AdminSubmission, action: 'approve' | 'reject' | 'complete' | 'uncomplete', extra?: { comment?: string; image_url?: string }) => {
    setSavingReview(rowKey(item))
    try {
      const response = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, user_id: item.user_id, exercise_id: item.exercise_id, ...extra }),
      })
      const result = await response.json() as { error?: string; status?: string; review_status?: string }
      if (!response.ok) throw new Error(result.error || 'Gagal menyimpan penilaian')
      if (action === 'approve' || action === 'reject') {
        patchRow(item, {
          review_status: action === 'approve' ? 'approved' : 'rejected',
          review_comment: action === 'approve' ? null : extra?.comment || null,
          review_image_url: action === 'approve' ? null : extra?.image_url || null,
          reviewed_at: new Date().toISOString(),
          // Approval completes the challenge; rejection reopens it. Mirror the
          // server-side student_progress write so the row stays consistent.
          status: action === 'approve' ? 'completed' : 'in_progress',
        })
      } else {
        patchRow(item, { status: result.status === 'completed' ? 'completed' : 'in_progress' })
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Gagal menyimpan penilaian', 'error')
    } finally {
      setSavingReview('')
    }
  }

  const openReject = (item: AdminSubmission) => {
    setRejecting(item)
    setRejectComment(item.review_comment || '')
    setRejectImage(item.review_image_url ? { url: item.review_image_url, name: 'Lampiran sebelumnya' } : null)
  }

  const handleRejectImage = async (file: File) => {
    setImageUploading(true)
    try {
      const form = new FormData()
      form.append('file', file)
      form.append('kind', 'image')
      const response = await fetch('/api/upload', { method: 'POST', body: form })
      const result = await response.json() as { url?: string; error?: string }
      if (!response.ok || !result.url) throw new Error(result.error || 'Gagal mengunggah gambar')
      setRejectImage({ url: result.url, name: file.name })
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Gagal mengunggah gambar', 'error')
    } finally {
      setImageUploading(false)
    }
  }

  const confirmReject = async () => {
    if (!rejecting) return
    if (!rejectComment.trim() && !rejectImage) return
    await sendAction(rejecting, 'reject', { comment: rejectComment.trim(), image_url: rejectImage?.url })
    setRejecting(null)
  }

  const exercises = useMemo(() => {
    const seen = new Map<string, string>()
    rows.forEach((item) => seen.set(item.exercise_id, item.exercise_title))
    return Array.from(seen, ([id, title]) => ({ id, title })).sort((a, b) => a.title.localeCompare(b.title))
  }, [rows])

  const filtered = rows.filter((item) => {
    const query = search.toLowerCase()
    const matchesSearch = !query
      || item.exercise_title.toLowerCase().includes(query)
      || (item.email || '').toLowerCase().includes(query)
      || (item.submitted_scratch_name || '').toLowerCase().includes(query)
    const matchesExercise = exerciseFilter === 'all' || item.exercise_id === exerciseFilter
    const matchesCategory = categoryFilter === 'all' || item.category_id === categoryFilter
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter
    const matchesSubmitted = !onlySubmitted || Boolean(item.submitted_scratch_url)
    const matchesReview = reviewFilter === 'all'
      || (reviewFilter === 'pending' && !item.review_status)
      || item.review_status === reviewFilter
    return matchesSearch && matchesExercise && matchesCategory && matchesStatus && matchesSubmitted && matchesReview
  }).sort((a, b) => Number(b.submitted_scratch_url && !b.review_status) - Number(a.submitted_scratch_url && !a.review_status))

  const pendingReviewCount = rows.filter((item) => item.submitted_scratch_url && item.review_status !== 'approved').length

  const submittedCount = rows.filter((item) => item.submitted_scratch_url).length
  const completedCount = rows.filter((item) => item.status === 'completed').length
  const getCategoryName = (categoryId: string | null) => {
    if (!categoryId) return 'Tanpa Kategori'
    return categories.find((category) => category.id === categoryId)?.name || 'Tanpa Kategori'
  }

  const handleDelete = (item: AdminSubmission) => {
    askConfirm(`Hapus file unggahan ${item.email || 'siswa ini'} untuk "${item.exercise_title}"? File akan dihapus permanen.`, () => void deleteSubmission(item))
  }

  const deleteSubmission = async (item: AdminSubmission) => {
    const key = rowKey(item)
    setDeleting(key)
    try {
      const response = await fetch('/api/submissions', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: item.user_id, exercise_id: item.exercise_id }),
      })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error || 'Gagal menghapus unggahan')
      setRows((current) => current.map((row) => row.user_id === item.user_id && row.exercise_id === item.exercise_id
        ? { ...row, submitted_scratch_url: null, submitted_scratch_name: null, submitted_at: null, review_status: null, review_comment: null, review_image_url: null, reviewed_at: null }
        : row))
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Gagal menghapus unggahan', 'error')
    } finally {
      setDeleting('')
    }
  }

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="border-b border-neutral-200 bg-white sticky top-0 z-40">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <h1 className="text-base font-bold text-neutral-900">Hasil Pekerjaan Siswa</h1>
          <div className="flex items-center gap-3">
            <Link href="/admin" className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-medium text-neutral-700 ring-1 ring-neutral-300 hover:bg-neutral-50 transition-colors">
              <ArrowLeft className="h-4 w-4" /> Kembali
            </Link>
            <LogoutButton className="hidden sm:inline-block text-sm font-medium text-neutral-600 hover:text-neutral-900" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: 'Total Pengerjaan', value: submissions.length, icon: Clock, color: 'bg-primary-100 text-primary-600' },
            { label: 'Sudah Unggah File', value: submittedCount, icon: Download, color: 'bg-secondary-100 text-secondary-600' },
            { label: 'Perlu Dinilai', value: pendingReviewCount, icon: Clock, color: 'bg-accent-100 text-accent-600' },
            { label: 'Selesai', value: completedCount, icon: CheckCircle2, color: 'bg-success-100 text-success-600' },
          ].map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="flex items-center gap-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', color)}>
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-2xl font-bold text-neutral-900">{value}</p>
                <p className="text-sm text-neutral-500">{label}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-400" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari siswa, latihan, atau nama file..." className={inputClass + ' pl-10'} />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:flex lg:items-center">
            <select value={exerciseFilter} onChange={(event) => setExerciseFilter(event.target.value)} className={inputClass}>
              <option value="all">Semua Latihan</option>
              {exercises.map((exercise) => <option key={exercise.id} value={exercise.id}>{exercise.title}</option>)}
            </select>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className={inputClass}>
              <option value="all">Semua Kategori</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={inputClass}>
              <option value="all">Semua Status</option>
              <option value="in_progress">Dikerjakan</option>
              <option value="completed">Selesai</option>
            </select>
            <label className="flex items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm font-medium text-neutral-700">
              <input type="checkbox" checked={onlySubmitted} onChange={(event) => setOnlySubmitted(event.target.checked)} className="h-4 w-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500" />
              Ada file
            </label>
            <select value={reviewFilter} onChange={(event) => setReviewFilter(event.target.value)} className={inputClass}>
              <option value="all">Semua Penilaian</option>
              <option value="pending">Menunggu</option>
              <option value="approved">Disetujui</option>
              <option value="rejected">Ditolak</option>
            </select>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-neutral-200 bg-neutral-50">
                <tr>
                  {['Siswa', 'Latihan', 'Checklist', 'Status', 'Penilaian', 'File Terakhir', 'Terakhir Diperbarui', 'Aksi'].map((heading) => (
                    <th key={heading} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-neutral-500">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filtered.map((item) => {
                  const href = downloadHref(item)
                  return (
                    <tr key={`${item.user_id}-${item.exercise_id}`} className="text-neutral-700 hover:bg-neutral-50/70 transition-colors">
                      <td className="px-4 py-4">
                        <div className="font-semibold text-neutral-900 break-all">{item.email || item.user_id}</div>
                      </td>
                      <td className="px-4 py-4">
                        <Link
                          href={`/exercises/${item.exercise_slug}?student=${encodeURIComponent(item.user_id)}&from=${encodeURIComponent('/admin/submissions')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-neutral-900 underline-offset-2 hover:text-primary-600 hover:underline"
                          title="Lihat deskripsi latihan dan checklist"
                        >
                          {item.exercise_title}
                        </Link>
                        <div className="text-sm text-neutral-500">{getCategoryName(item.category_id)}</div>
                      </td>
                      <td className="px-4 py-4 text-sm whitespace-nowrap">
                        {item.checklist_done}/{item.checklist_total}
                      </td>
                      <td className="px-4 py-4">
                        <span className={cn(
                          'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold',
                          item.status === 'completed' ? 'bg-success-100 text-success-700 ring-1 ring-success-200' : 'bg-accent-100 text-accent-700 ring-1 ring-accent-200'
                        )}>
                          {item.status === 'completed' ? 'Selesai' : 'Dikerjakan'}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className={cn(
                          'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold',
                          item.review_status === 'approved' ? 'bg-success-100 text-success-700 ring-1 ring-success-200'
                            : item.review_status === 'rejected' ? 'bg-red-100 text-red-700 ring-1 ring-red-200'
                              : 'bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200'
                        )}>
                          {item.review_status === 'approved' ? 'Disetujui' : item.review_status === 'rejected' ? 'Ditolak' : 'Menunggu'}
                        </span>
                        {item.review_status === 'rejected' && item.review_comment && (
                          <p className="mt-1 max-w-[16rem] text-xs text-neutral-500 line-clamp-2">{item.review_comment}</p>
                        )}
                      </td>
                      <td className="px-4 py-4 text-sm">
                        {item.submitted_scratch_name
                          ? <span className="break-all text-neutral-800">{item.submitted_scratch_name}</span>
                          : <span className="text-neutral-400">Belum ada</span>}
                      </td>
                      <td className="px-4 py-4 text-sm text-neutral-600 whitespace-nowrap">
                        {item.submitted_at
                          ? new Date(item.submitted_at).toLocaleString('id-ID')
                          : <span className="text-neutral-400">-</span>}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="flex flex-wrap items-center gap-1">
                          {href
                            ? <a href={href} download={item.submitted_scratch_name || 'project.sb3'} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-primary-600 hover:bg-primary-50 transition-colors"><Download className="h-4 w-4" />Unduh</a>
                            : <span className="px-2.5 text-sm text-neutral-400">-</span>}
                          <button
                            type="button"
                            onClick={() => sendAction(item, 'approve')}
                            disabled={!href || savingReview === rowKey(item)}
                            title={href ? 'Setujui hasil kerja' : 'Belum ada file'}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-success-700 hover:bg-success-50 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <ThumbsUp className="h-4 w-4" />Setujui
                          </button>
                          <button
                            type="button"
                            onClick={() => openReject(item)}
                            disabled={!href || savingReview === rowKey(item)}
                            title={href ? 'Tolak dengan masukan' : 'Belum ada file'}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-amber-700 hover:bg-amber-50 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <ThumbsDown className="h-4 w-4" />Tolak
                          </button>
                          <button
                            type="button"
                            onClick={() => sendAction(item, item.status === 'completed' ? 'uncomplete' : 'complete')}
                            disabled={savingReview === rowKey(item)}
                            title={item.status === 'completed' ? 'Batalkan selesai' : 'Tandai selesai'}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <CheckCircle2 className="h-4 w-4" />{item.status === 'completed' ? 'Batal Selesai' : 'Selesai'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            disabled={!href || deleting === rowKey(item)}
                            title={href ? 'Hapus unggahan' : 'Tidak ada file'}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />{deleting === rowKey(item) ? 'Menghapus...' : 'Hapus'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-neutral-500">Belum ada data pengerjaan yang cocok.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {rejecting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-neutral-900">Tolak hasil kerja</h2>
                <p className="mt-1 text-sm text-neutral-600">{rejecting.email} — {rejecting.exercise_title}</p>
              </div>
              <button type="button" onClick={() => setRejecting(null)} className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100" aria-label="Tutup">
                <X className="h-5 w-5" />
              </button>
            </div>

            <label className="mt-4 block text-sm font-medium text-neutral-700">
              Masukan untuk siswa
              <textarea
                value={rejectComment}
                onChange={(event) => setRejectComment(event.target.value)}
                rows={4}
                placeholder="Tulis apa yang perlu diperbaiki..."
                className={inputClass + ' mt-1.5 resize-none'}
              />
            </label>

            <div className="mt-3">
              <p className="text-sm font-medium text-neutral-700">Lampiran gambar (opsional)</p>
              {rejectImage && (
                <div className="mt-2 flex items-center gap-3 rounded-xl border border-neutral-200 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={rejectImage.url} alt="Lampiran masukan" className="h-14 w-14 rounded-lg object-cover" />
                  <span className="min-w-0 flex-1 truncate text-sm text-neutral-600">{rejectImage.name}</span>
                  <button type="button" onClick={() => setRejectImage(null)} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50" aria-label="Hapus gambar">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                disabled={imageUploading}
                className="mt-2 block w-full text-sm text-neutral-600 file:mr-4 file:rounded-xl file:border-0 file:bg-neutral-100 file:px-3 file:py-1.5 file:font-medium file:text-neutral-800 hover:file:bg-neutral-200 disabled:opacity-60"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void handleRejectImage(file)
                  event.target.value = ''
                }}
              />
              {imageUploading && <p className="mt-1 text-xs text-neutral-500">Mengunggah gambar...</p>}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setRejecting(null)} className="rounded-xl px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100">
                Batal
              </button>
              <button
                type="button"
                onClick={confirmReject}
                disabled={(!rejectComment.trim() && !rejectImage) || imageUploading || savingReview === rowKey(rejecting)}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingReview === rowKey(rejecting) ? 'Menyimpan...' : 'Tolak'}
              </button>
            </div>
          </div>
        </div>
      )}
      <NoticeHost toast={toast} confirmRequest={confirmRequest} onDismissConfirm={dismissConfirm} />
    </div>
  )
}
