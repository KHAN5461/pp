import { useCallback, useMemo, useRef, useState } from 'react';

export type ParallelJobStatus = 'working' | 'ready' | 'error';

export interface ParallelAgentJob {
  id: string;
  vreId: string;
  componentName: string;
  prompt: string;
  status: ParallelJobStatus;
  summary: string;
  cssOverrides: Record<string, string>;
  errorMessage?: string;
  startedAt: number;
  completedAt?: number;
}

export interface ParallelQueueSummary {
  workingCount: number;
  reviewCount: number;
  errorCount: number;
  totalCount: number;
  label: string;
}

export interface ParallelJobResultPayload {
  summary: string;
  cssOverrides: Record<string, string>;
}

/**
 * Pure reducer helpers for concurrent per-element (`vreId`) agent jobs.
 * Firing a new job for an already-queued `vreId` supersedes only that element
 * without disturbing other in-flight or completed jobs.
 */
export function enqueueParallelJob(
  queue: readonly ParallelAgentJob[],
  job: Pick<ParallelAgentJob, 'id' | 'vreId' | 'componentName' | 'prompt'> & { startedAt?: number },
): ParallelAgentJob[] {
  const nextJob: ParallelAgentJob = {
    id: job.id,
    vreId: job.vreId,
    componentName: job.componentName,
    prompt: job.prompt,
    status: 'working',
    summary: 'Running…',
    cssOverrides: {},
    startedAt: job.startedAt ?? Date.now(),
  };
  return [...queue.filter((item) => item.vreId !== job.vreId), nextJob];
}

export function completeParallelJob(
  queue: readonly ParallelAgentJob[],
  jobId: string,
  result: ParallelJobResultPayload,
  completedAt = Date.now(),
): ParallelAgentJob[] {
  return queue.map((item) =>
    item.id === jobId
      ? {
          ...item,
          status: 'ready',
          summary: result.summary,
          cssOverrides: { ...result.cssOverrides },
          errorMessage: undefined,
          completedAt,
        }
      : item,
  );
}

export function failParallelJob(
  queue: readonly ParallelAgentJob[],
  jobId: string,
  errorMessage: string,
  completedAt = Date.now(),
): ParallelAgentJob[] {
  return queue.map((item) =>
    item.id === jobId
      ? {
          ...item,
          status: 'error',
          summary: errorMessage,
          errorMessage,
          completedAt,
        }
      : item,
  );
}

export function removeParallelJob(
  queue: readonly ParallelAgentJob[],
  jobId: string,
): { nextQueue: ParallelAgentJob[]; removed: ParallelAgentJob | null } {
  let removed: ParallelAgentJob | null = null;
  const nextQueue = queue.filter((item) => {
    if (item.id === jobId) {
      removed = item;
      return false;
    }
    return true;
  });
  return { nextQueue, removed };
}

export function summarizeParallelQueue(
  queue: readonly ParallelAgentJob[],
): ParallelQueueSummary {
  let workingCount = 0;
  let reviewCount = 0;
  let errorCount = 0;
  for (const job of queue) {
    if (job.status === 'working') workingCount += 1;
    else if (job.status === 'ready') reviewCount += 1;
    else errorCount += 1;
  }
  const parts: string[] = [];
  if (workingCount > 0) parts.push(`${workingCount} working`);
  if (reviewCount > 0) parts.push(`${reviewCount} to review`);
  if (parts.length === 0 && errorCount > 0) {
    parts.push(`${errorCount} failed`);
  }
  return {
    workingCount,
    reviewCount,
    errorCount,
    totalCount: queue.length,
    label: parts.join(' · '),
  };
}

export interface UseParallelAgentQueueOptions {
  onAcceptJob?: (job: ParallelAgentJob) => void;
  onDiscardJob?: (job: ParallelAgentJob) => void;
  onPreviewJob?: (job: ParallelAgentJob | null) => void;
}

/**
 * Non-blocking concurrent agent queue keyed by `vreId`.
 * Allows firing multiple independent element prompts at once and independently
 * previewing, accepting, or discarding each completed result from the tool rail.
 */
export function useParallelAgentQueue(options: UseParallelAgentQueueOptions = {}) {
  const [jobs, setJobs] = useState<ParallelAgentJob[]>([]);
  const seqRef = useRef(0);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const enqueueAndRun = useCallback(
    (
      input: { vreId: string; componentName: string; prompt: string },
      runner: () => Promise<ParallelJobResultPayload>,
    ): string => {
      seqRef.current += 1;
      const jobId = `pjob-${input.vreId}-${seqRef.current}`;
      setJobs((prev) =>
        enqueueParallelJob(prev, {
          id: jobId,
          vreId: input.vreId,
          componentName: input.componentName,
          prompt: input.prompt,
        }),
      );

      void runner()
        .then((result) => {
          setJobs((prev) => completeParallelJob(prev, jobId, result));
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : 'Agent run failed';
          setJobs((prev) => failParallelJob(prev, jobId, message));
        });

      return jobId;
    },
    [],
  );

  const acceptJob = useCallback((jobId: string) => {
    setJobs((prev) => {
      const { nextQueue, removed } = removeParallelJob(prev, jobId);
      if (removed && removed.status === 'ready') {
        optionsRef.current.onAcceptJob?.(removed);
      }
      return nextQueue;
    });
  }, []);

  const discardJob = useCallback((jobId: string) => {
    setJobs((prev) => {
      const { nextQueue, removed } = removeParallelJob(prev, jobId);
      if (removed) {
        optionsRef.current.onDiscardJob?.(removed);
      }
      return nextQueue;
    });
  }, []);

  const previewJob = useCallback((job: ParallelAgentJob | null) => {
    optionsRef.current.onPreviewJob?.(job);
  }, []);

  const summary = useMemo(() => summarizeParallelQueue(jobs), [jobs]);

  return {
    jobs,
    summary,
    enqueueAndRun,
    acceptJob,
    discardJob,
    previewJob,
  };
}
