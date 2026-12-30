'use client';

// Growth Lab page — standalone page for viewing and managing growth experiments
// across all projects.
//
// Assumptions:
// - GET /api/user/builds returns { builds: UserBuild[], hostedApps: HostedApp[] }.
// - GET /api/growth/:taskId/experiments returns experiments for a given project.
// - Request identity is enforced by the backend via Cloudflare Access or x-user-id.
// - The page lets users select a project, then shows GrowthWorkspace for that project.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getUserBuilds, isApiError, type UserBuild } from '@/lib/api';
import GrowthWorkspace from '@/components/builder/workspaces/GrowthWorkspace';

export default function GrowthPage() {
  const [builds, setBuilds] = useState<UserBuild[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  useEffect(() => {
    getUserBuilds()
      .then((data) => {
        setBuilds(data.builds);
        if (data.builds.length > 0) {
          setSelectedTaskId(data.builds[0].taskId);
        }
        setLoading(false);
        console.log('[growth] loaded projects', { buildCount: data.builds.length });
      })
      .catch((err) => {
        console.error('[growth] page_load_error', err);
        if (isApiError(err) && err.status === 401) {
          setError('Please sign in to view growth experiments.');
        } else {
          setError('Failed to load projects. Please try refreshing.');
        }
        setLoading(false);
      });
  }, []);

  return (
    <div className="min-h-screen bg-[#0a0a0a] p-6 md:p-8">
      <div className="max-w-6xl mx-auto">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 mb-6">
          <Link
            href="/"
            className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            Home
          </Link>
          <span className="text-zinc-600 text-xs">/</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-200">
            Growth Lab
          </span>
        </div>

        <h1 className="text-2xl font-bold text-white mb-1">Growth Lab</h1>
        <p className="text-sm text-zinc-400 mb-6">
          ICE-ranked growth experiments for your projects. Select a project to view and manage experiments.
        </p>

        {/* Error */}
        {error && (
          <div className="mb-6 p-4 rounded-lg bg-zinc-900 border border-red-900 text-red-400 text-sm">
            {error}
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="h-32 rounded-lg bg-zinc-900 border border-zinc-800 animate-pulse" />
        )}

        {/* Content */}
        {!loading && !error && (
          <div className="flex gap-6">
            {/* Project sidebar */}
            <div className="w-64 shrink-0">
              <h2 className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500 mb-3">
                Projects
              </h2>
              {builds.length === 0 ? (
                <p className="text-sm text-zinc-500">No projects yet.</p>
              ) : (
                <div className="space-y-1">
                  {builds.map((build) => (
                    <button
                      key={build.taskId}
                      onClick={() => setSelectedTaskId(build.taskId)}
                      className={`w-full text-left px-3 py-2 font-mono text-[11px] rounded transition-colors ${
                        selectedTaskId === build.taskId
                          ? 'bg-zinc-800 text-white border border-[#22c55e]/40'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-transparent'
                      }`}
                    >
                      <div className="truncate">{build.projectName}</div>
                      <div className="text-[9px] text-zinc-600 mt-0.5">
                        {new Date(build.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Workspace */}
            <div className="flex-1 min-h-[400px] border border-zinc-800 bg-zinc-900 rounded-lg overflow-hidden">
              {selectedTaskId ? (
                <GrowthWorkspace taskId={selectedTaskId} />
              ) : (
                <div className="flex items-center justify-center h-full text-zinc-500 font-mono text-[11px]">
                  Select a project to view experiments
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <p className="mt-8 text-xs text-zinc-500 text-center">
          Experiments are generated automatically after each build.
        </p>
      </div>
    </div>
  );
}
