'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export default function Home() {
  const [health, setHealth] = useState<string>('checking...');

  useEffect(() => {
    api.health()
      .then((res) => setHealth(res.status))
      .catch(() => setHealth('error'));
  }, []);

  return (
    <main className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center">
      <h1 className="text-4xl font-bold mb-4">🗂️ dechaosbox</h1>
      <p className="text-gray-400 mb-8">AI-powered self-healing DevOps platform</p>
      <div className="bg-gray-900 rounded-lg p-6 border border-gray-800">
        <p className="text-sm text-gray-400">API Gateway Status</p>
        <p className={`text-xl font-semibold mt-1 ${
          health === 'ok' ? 'text-green-400' : 'text-red-400'
        }`}>
          {health === 'ok' ? '✅ Connected' : health === 'checking...' ? '⏳ Checking...' : '❌ Error'}
        </p>
      </div>
    </main>
  );
}
