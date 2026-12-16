type WorkTask = {id: string; status: string; due_date: string; assignee_id: string | null};

export function projectAttentionTasks<T extends WorkTask>(tasks: readonly T[], manager: boolean, actorId?: string) {
  const order = manager
    ? ['submitted','changes_requested','in_progress','todo']
    : ['changes_requested','in_progress','todo','submitted'];
  return tasks.filter(task => order.includes(task.status)).sort((a,b) => {
    if (!manager && actorId) {
      const own = Number(b.assignee_id === actorId) - Number(a.assignee_id === actorId);
      if (own) return own;
    }
    return order.indexOf(a.status) - order.indexOf(b.status)
      || a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id);
  }).slice(0,3);
}
