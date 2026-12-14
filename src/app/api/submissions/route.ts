import { getGoogleDriveToken } from '@/lib/google-drive'
import { getGoogleDriveId } from '@/lib/utils'
import { createClient as createAdminClient, type SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

// Review a student's submission (admin only):
//   { action: 'approve' | 'reject' | 'complete' | 'uncomplete', user_id, exercise_id, comment?, image_url? }
// Review state lives in submission_reviews (RLS: admin writes, student reads own).
// student_progress.status is completion: approve sets it, reject clears it.

const REVIEW_ACTIONS = new Set(['approve', 'reject', 'complete', 'uncomplete'])

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  if (user.app_metadata?.role !== 'admin') {
    return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const action = typeof body.action === 'string' ? body.action : ''
  const userId = typeof body.user_id === 'string' ? body.user_id.trim() : ''
  const exerciseId = typeof body.exercise_id === 'string' ? body.exercise_id.trim() : ''
  if (!REVIEW_ACTIONS.has(action)) {
    return NextResponse.json({ error: 'action tidak dikenal' }, { status: 400 })
  }
  if (!userId || !exerciseId) {
    return NextResponse.json({ error: 'user_id dan exercise_id wajib diisi' }, { status: 400 })
  }

  if (action === 'complete' || action === 'uncomplete') {
    const completed = action === 'complete'
    const { data, error } = await supabase
      .from('student_progress')
      .update({ status: completed ? 'completed' : 'in_progress', completed_at: completed ? new Date().toISOString() : null })
      .eq('user_id', userId)
      .eq('exercise_id', exerciseId)
      .select('status')
      .maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'Siswa belum mengerjakan latihan ini' }, { status: 404 })
    return NextResponse.json({ success: true, status: data.status })
  }

  const comment = typeof body.comment === 'string' ? body.comment.trim() : ''
  const imageUrl = typeof body.image_url === 'string' ? body.image_url.trim() : ''
  if (action === 'reject' && !comment && !imageUrl) {
    return NextResponse.json({ error: 'Isi komentar atau lampirkan gambar' }, { status: 400 })
  }

  const { error } = await supabase
    .from('submission_reviews')
    .upsert({
      user_id: userId,
      exercise_id: exerciseId,
      status: action === 'approve' ? 'approved' : 'rejected',
      comment: action === 'approve' ? null : comment || null,
      image_url: action === 'approve' ? null : imageUrl || null,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
    }, { onConflict: 'user_id,exercise_id' })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Append-only history: the student's feedback tab reads every review ever given.
  const { error: historyError } = await supabase
    .from('submission_review_events')
    .insert({
      user_id: userId,
      exercise_id: exerciseId,
      status: action === 'approve' ? 'approved' : 'rejected',
      comment: comment || null,
      image_url: imageUrl || null,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
    })
  if (historyError) console.error('Failed to record review history:', historyError)

  // Approval means the work is done: mark the challenge completed. A rejection
  // means it is not: clear completion so the student sees it as needing revision.
  // RLS lets admins write any student_progress row.
  await supabase
    .from('student_progress')
    .update(action === 'approve'
      ? { status: 'completed', completed_at: new Date().toISOString() }
      : { status: 'in_progress', completed_at: null })
    .eq('user_id', userId)
    .eq('exercise_id', exerciseId)

  return NextResponse.json({
    success: true,
    review_status: action === 'approve' ? 'approved' : 'rejected',
    status: action === 'approve' ? 'completed' : 'in_progress',
  })
}

// Deletes an uploaded Scratch submission: the file itself (Drive or Supabase
// fallback) plus the submission columns on student_progress.
// Allowed for the owning student (their own progress) or an admin (any progress).
// Exercise/checklist progress is left alone.

export function supabaseUploadPath(url: string): string | null {
  const marker = '/storage/v1/object/public/uploads/'
  const index = url.indexOf(marker)
  if (index === -1) return null
  return decodeURIComponent(url.slice(index + marker.length).split('?')[0]) || null
}

async function deleteStoredFile(url: string, ownerId: string, storage: SupabaseClient) {
  const driveId = url.startsWith('/api/upload?') ? getGoogleDriveId(url) : null
  if (driveId) {
    const token = await getGoogleDriveToken()
    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?supportsAllDrives=true`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
    )
    // 404 = already gone; treat as success.
    if (!response.ok && response.status !== 404) {
      throw new Error(`Gagal menghapus file Drive: ${response.status}`)
    }
    return
  }

  const path = supabaseUploadPath(url)
  if (!path || path.split('/')[0] !== ownerId) {
    throw new Error('Lokasi file tidak dikenali')
  }

  const { error } = await storage.storage.from('uploads').remove([path])
  if (error) throw new Error(`Gagal menghapus file: ${error.message}`)
}

export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const exerciseId = typeof body.exercise_id === 'string' ? body.exercise_id : ''
  const isAdmin = user.app_metadata?.role === 'admin'
  const targetUserId = typeof body.user_id === 'string' && body.user_id ? body.user_id : user.id
  if (isAdmin ? !exerciseId || !targetUserId : !exerciseId) {
    return NextResponse.json({ error: 'exercise_id wajib diisi' }, { status: 400 })
  }
  if (!isAdmin && targetUserId !== user.id) {
    return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 403 })
  }

  // The student client is enough to read: RLS exposes own rows, admin policy exposes all.
  const { data: progress, error: readError } = await supabase
    .from('student_progress')
    .select('submitted_scratch_url')
    .eq('user_id', targetUserId)
    .eq('exercise_id', exerciseId)
    .maybeSingle()

  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })
  if (!progress?.submitted_scratch_url) {
    return NextResponse.json({ error: 'Tidak ada file unggahan untuk dihapus' }, { status: 404 })
  }

  try {
    // Deleting another user's file needs service role: the uploads bucket only
    // lets the file's own folder (user id) delete. Own files use the caller's JWT.
    let storage: SupabaseClient = supabase
    if (targetUserId !== user.id) {
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
      if (!serviceKey) {
        return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY belum diatur' }, { status: 500 })
      }
      storage = createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        serviceKey,
        { auth: { persistSession: false, autoRefreshToken: false } },
      )
    }
    await deleteStoredFile(progress.submitted_scratch_url, targetUserId, storage)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Gagal menghapus file' },
      { status: 502 },
    )
  }

  const { error: updateError } = await supabase
    .from('student_progress')
    .update({ submitted_scratch_url: null, submitted_scratch_name: null, submitted_at: null })
    .eq('user_id', targetUserId)
    .eq('exercise_id', exerciseId)

  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })

  return NextResponse.json({ success: true })
}
