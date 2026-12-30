// A whole edit asked of the local model, run on the server in the background.
// A plan can take over half an hour, so the page starts a job and polls it rather
// than holding one request open, and can pick it up again after a reload.

import { apiUrl } from '$lib/api'

export interface GenaiJob {
  id: string
  status: 'running' | 'completed' | 'failed'
  instruction: string
  vision: boolean
  progress: string | null
  /** answered: the request was a question; answer is the reply, and nothing was saved. */
  result: { name?: string; summary?: string; filename?: string; answered?: boolean; answer?: string } | null
  error: string | null
  startedAt: string
  finishedAt: string | null
}

/** An answer from the server that says no, as opposed to no answer at all. */
export class GenaiJobError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly job?: GenaiJob,
  ) {
    super(message)
  }
}

function jobsUrl(name: string, id = ''): string {
  return apiUrl(`/api/projects/${encodeURIComponent(name)}/genai-jobs${id ? `/${id}` : ''}`)
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init)
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new GenaiJobError(data?.error ?? `Request failed (HTTP ${r.status})`, r.status, data?.job)
  return data as T
}

export function createGenaiJob(name: string, instruction: string, vision: boolean): Promise<GenaiJob> {
  return request(jobsUrl(name), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ instruction, vision }),
  })
}

export function getGenaiJob(name: string, id: string): Promise<GenaiJob> {
  return request(jobsUrl(name, id))
}

export async function latestGenaiJob(name: string): Promise<GenaiJob | null> {
  const { jobs } = await request<{ jobs: GenaiJob[] }>(jobsUrl(name))
  return jobs[0] ?? null
}

export function stopGenaiJob(name: string, id: string): Promise<GenaiJob> {
  return request(jobsUrl(name, id), { method: 'DELETE' })
}
