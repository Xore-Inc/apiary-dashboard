// The run limit's way out (apiary-dashboard#607): the caller's own oldest
// active runs on the workbench tab, all selected, ready to archive.
export const ARCHIVE_OLDEST_HREF =
  '/payload-workbench/results?tab=workbench&order=oldest&mine=true&count=25&select=all'

/** Whether a refused run start is the backend's per-owner run limit. */
export const isRunLimitRefusal = (message: string | undefined): boolean =>
  !!message && /analysis run limit/i.test(message)
