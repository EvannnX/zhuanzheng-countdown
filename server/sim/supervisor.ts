import type { ActKind, TaskView } from '../../shared/protocol.ts';

/** Morning acts a supervisor has no use for: grooming, and the breakfast, snacks and seats that are scarce for interns. */
export const INTERN_ONLY_ACTS: readonly ActKind[] = ['wash', 'dress', 'breakfast', 'pancake', 'seat'];

/** Morning chores that only matter to someone still chasing KPI. */
const INTERN_CHORES: readonly string[] = ['wash', 'dress', 'eat', 'pancake', 'seat'];
const EXIT_CHORE = 'exit';
const EXIT_TEXT = '监工不用洗漱，也不算迟到。直接出门';

/** The commute to-do list with the intern-only chores taken out: a supervisor just has to get there. */
export function supervisorTasks(tasks: readonly TaskView[]): TaskView[] {
  return tasks.filter((t) => !INTERN_CHORES.includes(t.uid)).map((t) => (t.uid === EXIT_CHORE ? { ...t, text: EXIT_TEXT } : t));
}
