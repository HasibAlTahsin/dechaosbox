import { ApiStatus } from '@/components/ApiStatus';

export default function Home() {
  return (
    <main className="min-h-screen bg-gray-950 text-white">

      {/* Navbar */}
      <nav className="border-b border-gray-800 px-6 py-4 flex items-center justify-between">
        <span className="text-xl font-bold">🗂️ dechaosbox</span>
        <ApiStatus />
      </nav>

      {/* Hero */}
      <div className="flex flex-col items-center justify-center py-24 px-4 text-center">
        <h1 className="text-5xl font-bold mb-4 bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
          AI-Powered DevOps
        </h1>
        <p className="text-gray-400 text-lg mb-8 max-w-xl">
          Self-healing infrastructure, intelligent deployments, and real-time chaos engineering.
        </p>
        <div className="flex gap-4">
          <button className="bg-blue-600 hover:bg-blue-700 px-6 py-3 rounded-lg font-semibold transition">
            Get Started
          </button>
          <button className="border border-gray-700 hover:border-gray-500 px-6 py-3 rounded-lg font-semibold transition">
            View Docs
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl mx-auto px-6 pb-24">
        <div className="bg-gray-900 rounded-xl p-6 border border-gray-800">
          <p className="text-gray-400 text-sm">Total Projects</p>
          <p className="text-3xl font-bold mt-1">0</p>
        </div>
        <div className="bg-gray-900 rounded-xl p-6 border border-gray-800">
          <p className="text-gray-400 text-sm">Active Deployments</p>
          <p className="text-3xl font-bold mt-1">0</p>
        </div>
        <div className="bg-gray-900 rounded-xl p-6 border border-gray-800">
          <p className="text-gray-400 text-sm">AI Incidents Resolved</p>
          <p className="text-3xl font-bold mt-1">0</p>
        </div>
      </div>

    </main>
  );
}
