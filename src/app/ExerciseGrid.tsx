import { getCategories, getPublishedExercises } from '@/lib/supabase/queries'
import { createClient } from '@/lib/supabase/server'
import { ExerciseCard } from '@/components/ExerciseCard'

interface ExerciseGridProps {
  searchParams: Promise<{ category?: string; difficulty?: string }>
}

export async function ExerciseGrid({ searchParams }: ExerciseGridProps) {
  const resolvedSearchParams = await searchParams
  const selectedCategory = resolvedSearchParams.category || 'all'
  const selectedDifficulty = resolvedSearchParams.difficulty || 'all'

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const [categories, exercises, progressResult, reviewResult] = await Promise.all([
    getCategories(),
    getPublishedExercises(),
    user
      ? supabase.from('student_progress').select('exercise_id').eq('user_id', user.id).eq('status', 'completed')
      : Promise.resolve({ data: [] }),
    // Current reviews only: the resubmit trigger deletes the row, so a rejected
    // entry means the latest upload still needs work and an approved one is done.
    user
      ? supabase.from('submission_reviews').select('exercise_id, status').eq('user_id', user.id)
      : Promise.resolve({ data: [] }),
  ])

  const completedExerciseIds = (progressResult.data || []).map((item) => item.exercise_id)
  const rejectedExerciseIds = new Set((reviewResult.data || []).filter((item) => item.status === 'rejected').map((item) => item.exercise_id))
  const approvedExerciseIds = new Set((reviewResult.data || []).filter((item) => item.status === 'approved').map((item) => item.exercise_id))
  const isDone = (id: string) => completedExerciseIds.includes(id) || approvedExerciseIds.has(id)

  const filteredExercises = exercises
    .filter((exercise) => {
      const categoryMatch = selectedCategory === 'all'
        || (exercise.category_ids?.length ? exercise.category_ids.includes(selectedCategory) : exercise.category_id === selectedCategory)
      const difficultyMatch = selectedDifficulty === 'all' || exercise.difficulty === selectedDifficulty
      return categoryMatch && difficultyMatch
    })
    // Finished work (completed or approved) sinks to the bottom; original
    // sort_order is preserved within each group.
    .sort((a, b) => Number(isDone(a.id)) - Number(isDone(b.id)))

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {filteredExercises.map((exercise) => (
        <ExerciseCard
          key={exercise.id}
          exercise={exercise}
          categories={categories}
          completed={completedExerciseIds.includes(exercise.id)}
          approved={approvedExerciseIds.has(exercise.id)}
          needsRevision={rejectedExerciseIds.has(exercise.id) && !isDone(exercise.id)}
        />
      ))}
    </div>
  )
}
