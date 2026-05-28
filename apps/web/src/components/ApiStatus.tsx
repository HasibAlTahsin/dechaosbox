"use client";
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function ApiStatus() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['health'],
    queryFn: api.health,
    refetchInterval: 30_000,
  });

  if (isLoading) return (
    <span className="text-yellow-400 text-sm">⏳ Checking...</span>
  );

  if (error) return (
    <span className="text-red-400 text-sm">● API Offline</span>
  );

  return (
    <span className="text-green-400 text-sm">● API Online</span>
  );
}
