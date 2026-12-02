'use client';

import { useCallback, useEffect, useState } from 'react';
import { SERVER_URL } from './config';

export interface GoalView {
  id: number;
  type: string;
  label: string;
  target: number;
  unit: string;
  direction: 'min' | 'max';
  step: number;
  why: string;
  current: number | null;
  progress: number;
  games: number;
  status: 'ok' | 'risk' | 'pending';
}
export interface GoalsSummary {
  weekStart: number;
  goals: GoalView[];
  lastWeek: { weekStart: number; goals: Array<GoalView & { done: boolean }> } | null;
  catalog: Array<{ type: string; unit: string; step: number; direction: 'min' | 'max' }>;
  maxActive: number;
}

/** Objetivos de la semana: ver, agregar, editar el número y descartar (cada acción devuelve el resumen nuevo). */
export function useGoals() {
  const [data, setData] = useState<GoalsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const call = useCallback(async (path: string, init?: RequestInit) => {
    try {
      const res = await fetch(`${SERVER_URL}${path}`, {
        ...init,
        headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
      });
      const json = await res.json();
      if (!res.ok) {
        setError((json as { error?: string }).error ?? 'No pude hacer ese cambio.');
        return false;
      }
      setError(null);
      setData(json as GoalsSummary);
      return true;
    } catch {
      setError('No pude hablar con la app local.');
      return false;
    }
  }, []);
  useEffect(() => void call('/api/goals'), [call]);
  return {
    data,
    error,
    add: (type: string, target: number) =>
      call('/api/goals', { method: 'POST', body: JSON.stringify({ type, target }) }),
    edit: (id: number, target: number) =>
      call(`/api/goals/${id}`, { method: 'PATCH', body: JSON.stringify({ target }) }),
    dismiss: (id: number) => call(`/api/goals/${id}`, { method: 'DELETE' }),
  };
}
