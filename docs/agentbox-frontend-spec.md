# AgentBox Frontend Specification

## Component Architecture & Implementation Guide

---

## 1. Technology Stack

| Layer      | Technology               | Rationale                                   |
| ---------- | ------------------------ | ------------------------------------------- |
| Framework  | Next.js 14 (App Router)  | SSR, API routes, file-based routing         |
| Styling    | Tailwind CSS + shadcn/ui | Rapid development, consistent design system |
| State      | Zustand                  | Lightweight, no boilerplate                 |
| Real-time  | Native EventSource (SSE) | Simple, built-in, no websocket complexity   |
| Forms      | React Hook Form + Zod    | Type-safe validation                        |
| Auth       | Clerk                    | Quick setup, good DX, handles edge cases    |
| Deployment | Cloudflare Pages         | Same ecosystem, edge rendering              |

---

## 2. Application Structure

```
agentbox-frontend/
├── app/
│   ├── (auth)/
│   │   ├── sign-in/[[...sign-in]]/page.tsx
│   │   └── sign-up/[[...sign-up]]/page.tsx
│   ├── (dashboard)/
│   │   ├── layout.tsx              # Dashboard shell with sidebar
│   │   ├── page.tsx                # Task list / home
│   │   ├── tasks/
│   │   │   ├── page.tsx            # All tasks list
│   │   │   ├── new/page.tsx        # Create task
│   │   │   └── [id]/page.tsx       # Task detail + live progress
│   │   ├── templates/
│   │   │   ├── page.tsx            # Browse templates
│   │   │   └── [slug]/page.tsx     # Template detail
│   │   ├── workspace/
│   │   │   └── page.tsx            # File browser
│   │   └── settings/
│   │       └── page.tsx            # User settings
│   ├── api/
│   │   └── [...proxy]/route.ts     # Proxy to Worker API
│   ├── layout.tsx                  # Root layout
│   └── page.tsx                    # Landing (redirect to dashboard)
├── components/
│   ├── ui/                         # shadcn components
│   ├── tasks/
│   │   ├── TaskCard.tsx
│   │   ├── TaskList.tsx
│   │   ├── TaskDetail.tsx
│   │   ├── TaskProgress.tsx
│   │   ├── TaskForm.tsx
│   │   └── ExecutionLog.tsx
│   ├── templates/
│   │   ├── TemplateCard.tsx
│   │   ├── TemplateGrid.tsx
│   │   └── TemplateForm.tsx
│   ├── workspace/
│   │   ├── FileBrowser.tsx
│   │   ├── FileCard.tsx
│   │   └── FilePreview.tsx
│   ├── layout/
│   │   ├── Sidebar.tsx
│   │   ├── Header.tsx
│   │   └── Shell.tsx
│   └── shared/
│       ├── LoadingState.tsx
│       ├── ErrorState.tsx
│       └── EmptyState.tsx
├── lib/
│   ├── api.ts                      # API client
│   ├── hooks/
│   │   ├── useTask.ts
│   │   ├── useTaskStream.ts
│   │   ├── useTasks.ts
│   │   └── useTemplates.ts
│   ├── stores/
│   │   └── taskStore.ts
│   └── utils.ts
├── types/
│   └── index.ts                    # Shared types
└── styles/
    └── globals.css
```

---

## 3. Page Wireframes

### 3.1 Dashboard Home (`/`)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ┌──────────┐                                              [+ New Task]     │
│ │ AgentBox │  Tasks    Templates    Workspace    Settings                  │
│ └──────────┘                                                               │
├────────────────────────────────────────────────────────────────────────────┤
│                                                                            │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  🚀 Quick Start                                                      │   │
│  │                                                                      │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌────────────┐  │   │
│  │  │ 🔍 Research │  │ 📝 Content  │  │ 📊 Analysis │  │ ✨ Custom  │  │   │
│  │  │             │  │             │  │             │  │            │  │   │
│  │  │ Competitor  │  │ Blog post,  │  │ Data crunch │  │ Describe   │  │   │
│  │  │ analysis    │  │ briefs      │  │ & insights  │  │ any task   │  │   │
│  │  └─────────────┘  └─────────────┘  └─────────────┘  └────────────┘  │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                            │
│  Recent Tasks                                           [View All →]       │
│  ─────────────────────────────────────────────────────────────────────     │
│                                                                            │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │ ● Competitor Pricing Analysis           Completed    2 min ago      │   │
│  │   Research • 3 files                    ████████████ 100%           │   │
│  ├─────────────────────────────────────────────────────────────────────┤   │
│  │ ◐ Q1 Content Calendar                   Executing    Step 4/6       │   │
│  │   Content • In progress                 ████████░░░░ 67%            │   │
│  ├─────────────────────────────────────────────────────────────────────┤   │
│  │ ○ Market Size Report                    Pending      Queued         │   │
│  │   Research • Waiting                    ░░░░░░░░░░░░ 0%             │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                            │
│  Usage This Month                                                          │
│  ─────────────────────────────────────────────────────────────────────     │
│  │ 34/50 tasks used    │ 2.1/10 GB storage    │ $4.12 estimated cost │    │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
```

### 3.2 Create Task (`/tasks/new`)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ← Back                                           New Task                  │
├────────────────────────────────────────────────────────────────────────────┤
│                                                                            │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                                                                      │   │
│  │  What do you want to accomplish?                                    │   │
│  │  ┌───────────────────────────────────────────────────────────────┐  │   │
│  │  │                                                               │  │   │
│  │  │  Research the top 10 project management tools and create a   │  │   │
│  │  │  comparison spreadsheet with pricing, key features, and      │  │   │
│  │  │  ideal use cases for each...                                 │  │   │
│  │  │                                                               │  │   │
│  │  │                                                               │  │   │
│  │  └───────────────────────────────────────────────────────────────┘  │   │
│  │                                                    [Attach files ↑]  │   │
│  │                                                                      │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                            │
│  Or start from a template:                                                 │
│                                                                            │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ Competitor   │  │ Content      │  │ Data         │  │ Code         │   │
│  │ Research     │  │ Brief        │  │ Analysis     │  │ Review       │   │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘   │
│                                                                            │
│  ─────────────────────────────────────────────────────────────────────     │
│                                                                            │
│  Output format:  [Spreadsheet ▼]    Priority:  [Normal ▼]                 │
│                                                                            │
│                        [ Cancel ]   [ Start Task → ]                       │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
```

### 3.3 Task Detail with Live Progress (`/tasks/[id]`)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ← Tasks                                      Competitor Pricing Analysis   │
├────────────────────────────────────────────────────────────────────────────┤
│                                                                            │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  STATUS: Executing                                      Step 4 of 6 │   │
│  │  ═══════════════════════════════════════════════░░░░░░░░░░░ 67%    │   │
│  │                                                                      │   │
│  │  ⏱ Started 47 seconds ago    💰 Est. cost: $0.08    🎯 ETA: 30s     │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                            │
│  ┌────────────────────────────────┬────────────────────────────────────┐   │
│  │  Execution Plan                │  Live Output                       │   │
│  │  ──────────────────────────    │  ──────────────────────────────    │   │
│  │                                │                                    │   │
│  │  ✓ 1. Search Mixpanel pricing  │  Searching Amplitude pricing...    │   │
│  │     Found pricing page         │                                    │   │
│  │     1,247 tokens               │  > Found enterprise tier: Custom   │   │
│  │                                │  > Growth tier: $49/mo             │   │
│  │  ✓ 2. Search Amplitude pricing │  > Free tier available             │   │
│  │     Extracted all tiers        │                                    │   │
│  │     1,089 tokens               │  Synthesizing comparison matrix... │   │
│  │                                │                                    │   │
│  │  ✓ 3. Search Heap pricing      │  ┌─────────────────────────────┐   │   │
│  │     Enterprise focus           │  │ Tool     │ Free │ Growth   │   │   │
│  │     892 tokens                 │  ├─────────────────────────────┤   │   │
│  │                                │  │ Mixpanel │ ✓    │ $25/mo   │   │   │
│  │  ◐ 4. Synthesize comparison    │  │ Amplitude│ ✓    │ $49/mo   │   │   │
│  │     Running...                 │  │ Heap     │ ✓    │ $65/mo   │   │   │
│  │                                │  └─────────────────────────────┘   │   │
│  │  ○ 5. Generate spreadsheet     │                                    │   │
│  │     Pending                    │                                    │   │
│  │                                │                                    │   │
│  │  ○ 6. Quality check            │                                    │   │
│  │     Pending                    │                                    │   │
│  │                                │                                    │   │
│  └────────────────────────────────┴────────────────────────────────────┘   │
│                                                                            │
│  [ Cancel Task ]                                                           │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
```

### 3.4 Task Completed State

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ← Tasks                                      Competitor Pricing Analysis   │
├────────────────────────────────────────────────────────────────────────────┤
│                                                                            │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  ✓ COMPLETED                                             1m 23s     │   │
│  │  ═══════════════════════════════════════════════════════════ 100%   │   │
│  │                                                                      │   │
│  │  🎯 6 steps completed    💰 Cost: $0.12    📊 8,432 tokens          │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                            │
│  Deliverables                                                              │
│  ─────────────────────────────────────────────────────────────────────     │
│                                                                            │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  📊 competitor-analysis.xlsx                              45 KB     │   │
│  │  Spreadsheet • Created just now                                     │   │
│  │                                                                      │   │
│  │  ┌───────────────────────────────────────────────────────────────┐  │   │
│  │  │ [Preview showing first few rows of spreadsheet]               │  │   │
│  │  │ Tool      | Free Tier | Growth  | Enterprise | Key Features   │  │   │
│  │  │ Mixpanel  | ✓        | $25/mo  | Custom     | Funnels, ...   │  │   │
│  │  │ Amplitude | ✓        | $49/mo  | Custom     | Behavioral...  │  │   │
│  │  └───────────────────────────────────────────────────────────────┘  │   │
│  │                                                                      │   │
│  │              [ Preview Full ]         [ ↓ Download ]                │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                            │
│  Execution Log                                               [Expand ↓]    │
│  ─────────────────────────────────────────────────────────────────────     │
│  ✓ Step 1: Search Mixpanel pricing (1,247 tokens, 12s)                     │
│  ✓ Step 2: Search Amplitude pricing (1,089 tokens, 11s)                    │
│  ✓ Step 3: Search Heap pricing (892 tokens, 9s)                            │
│  ...                                                                       │
│                                                                            │
│  [ 🔄 Run Similar Task ]    [ 📋 Copy as Template ]    [ 🗑 Delete ]       │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
```

### 3.5 Workspace / Files (`/workspace`)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ Workspace                                          2.1 GB / 10 GB used     │
├────────────────────────────────────────────────────────────────────────────┤
│                                                                            │
│  🔍 Search files...                        Sort: [Recent ▼]  View: [Grid]  │
│                                                                            │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                                                                      │   │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────────┐     │   │
│  │  │    📊      │  │    📄      │  │    📊      │  │    📝      │     │   │
│  │  │            │  │            │  │            │  │            │     │   │
│  │  │ competitor │  │ q1-content │  │ market-    │  │ sop-       │     │   │
│  │  │ -analysis  │  │ -calendar  │  │ sizing     │  │ template   │     │   │
│  │  │ .xlsx      │  │ .docx      │  │ .xlsx      │  │ .md        │     │   │
│  │  │            │  │            │  │            │  │            │     │   │
│  │  │ 45 KB      │  │ 23 KB      │  │ 67 KB      │  │ 12 KB      │     │   │
│  │  │ 2 min ago  │  │ 1 hour ago │  │ Yesterday  │  │ 3 days ago │     │   │
│  │  └────────────┘  └────────────┘  └────────────┘  └────────────┘     │   │
│  │                                                                      │   │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────────┐     │   │
│  │  │    📄      │  │    📊      │  │    📝      │  │    📊      │     │   │
│  │  │            │  │            │  │            │  │            │     │   │
│  │  │ investor-  │  │ sales-     │  │ api-spec   │  │ user-      │     │   │
│  │  │ update     │  │ pipeline   │  │            │  │ research   │     │   │
│  │  │ .docx      │  │ .xlsx      │  │ .md        │  │ .xlsx      │     │   │
│  │  │            │  │            │  │            │  │            │     │   │
│  │  │ 34 KB      │  │ 89 KB      │  │ 8 KB       │  │ 156 KB     │     │   │
│  │  │ Last week  │  │ Last week  │  │ 2 wks ago  │  │ 2 wks ago  │     │   │
│  │  └────────────┘  └────────────┘  └────────────┘  └────────────┘     │   │
│  │                                                                      │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                            │
│                              [ Load More ]                                 │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Core Components

### 4.1 TaskProgress Component

```tsx
// components/tasks/TaskProgress.tsx

"use client";

import { useEffect, useState } from "react";
import { Task, ExecutionLogEntry } from "@/types";
import { cn } from "@/lib/utils";
import { CheckCircle, Circle, Loader2, XCircle } from "lucide-react";

interface TaskProgressProps {
  taskId: string;
  initialTask?: Task;
}

export function TaskProgress({ taskId, initialTask }: TaskProgressProps) {
  const [task, setTask] = useState<Task | null>(initialTask || null);
  const [currentOutput, setCurrentOutput] = useState<string>("");
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    const eventSource = new EventSource(`/api/tasks/${taskId}/stream`);

    eventSource.onopen = () => setIsConnected(true);

    eventSource.addEventListener("status", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) => (prev ? { ...prev, status: data.status } : null));
    });

    eventSource.addEventListener("plan", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) =>
        prev
          ? { ...prev, plan: data.plan, totalSteps: data.plan.steps.length }
          : null,
      );
    });

    eventSource.addEventListener("step", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) => {
        if (!prev) return null;
        const newLog: ExecutionLogEntry = {
          timestamp: new Date().toISOString(),
          stepNumber: data.stepNumber,
          action: data.action,
          status: data.status,
          message: data.description || "",
          tokensUsed: data.tokensUsed,
        };
        return {
          ...prev,
          currentStep: data.stepNumber,
          executionLog: [...prev.executionLog, newLog],
        };
      });
    });

    eventSource.addEventListener("output", (e) => {
      const data = JSON.parse(e.data);
      setCurrentOutput(data.content);
    });

    eventSource.addEventListener("artifact", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) =>
        prev ? { ...prev, artifacts: [...prev.artifacts, data] } : null,
      );
    });

    eventSource.addEventListener("complete", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) =>
        prev
          ? {
              ...prev,
              status: "completed",
              artifacts: data.artifacts,
              tokensUsed: data.totalTokens,
            }
          : null,
      );
      eventSource.close();
    });

    eventSource.addEventListener("error", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) =>
        prev ? { ...prev, status: "failed", errorMessage: data.error } : null,
      );
      eventSource.close();
    });

    eventSource.onerror = () => {
      setIsConnected(false);
      eventSource.close();
    };

    return () => eventSource.close();
  }, [taskId]);

  if (!task) return <LoadingState />;

  const progress =
    task.totalSteps > 0
      ? Math.round((task.currentStep / task.totalSteps) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      <div
        className={cn(
          "rounded-lg p-6 border",
          task.status === "completed" && "bg-green-500/10 border-green-500/30",
          task.status === "executing" && "bg-blue-500/10 border-blue-500/30",
          task.status === "failed" && "bg-red-500/10 border-red-500/30",
          task.status === "pending" && "bg-gray-500/10 border-gray-500/30",
        )}
      >
        <div className="flex justify-between items-center mb-4">
          <span className="text-sm font-medium uppercase tracking-wide">
            {task.status === "executing" ? "Executing" : task.status}
          </span>
          {task.totalSteps > 0 && (
            <span className="text-sm text-muted-foreground">
              Step {task.currentStep} of {task.totalSteps}
            </span>
          )}
        </div>

        {/* Progress Bar */}
        <div className="h-2 bg-secondary rounded-full overflow-hidden">
          <div
            className={cn(
              "h-full transition-all duration-500 ease-out",
              task.status === "completed" && "bg-green-500",
              task.status === "executing" && "bg-blue-500",
              task.status === "failed" && "bg-red-500",
            )}
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Metrics */}
        <div className="flex gap-6 mt-4 text-sm text-muted-foreground">
          {task.startedAt && <span>⏱ {getElapsedTime(task.startedAt)}</span>}
          <span>💰 Est. ${(task.tokensUsed * 0.000015).toFixed(2)}</span>
          {task.status === "executing" && (
            <span>🎯 ETA: {getEstimatedTime(task)}</span>
          )}
        </div>
      </div>

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Execution Plan */}
        <div className="border rounded-lg p-4">
          <h3 className="font-semibold mb-4">Execution Plan</h3>
          <div className="space-y-3">
            {task.plan?.steps.map((step) => {
              const logEntry = task.executionLog.find(
                (l) => l.stepNumber === step.stepNumber,
              );
              const status = logEntry?.status || "pending";

              return (
                <div key={step.stepNumber} className="flex gap-3">
                  <div className="flex-shrink-0 mt-0.5">
                    {status === "completed" && (
                      <CheckCircle className="w-5 h-5 text-green-500" />
                    )}
                    {status === "running" && (
                      <Loader2 className="w-5 h-5 text-blue-500 animate-spin" />
                    )}
                    {status === "failed" && (
                      <XCircle className="w-5 h-5 text-red-500" />
                    )}
                    {status === "pending" && (
                      <Circle className="w-5 h-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p
                      className={cn(
                        "text-sm",
                        status === "pending" && "text-muted-foreground",
                      )}
                    >
                      {step.stepNumber}. {step.description}
                    </p>
                    {logEntry?.tokensUsed && (
                      <p className="text-xs text-muted-foreground">
                        {logEntry.tokensUsed.toLocaleString()} tokens
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Output */}
        <div className="border rounded-lg p-4">
          <h3 className="font-semibold mb-4">Live Output</h3>
          <div className="bg-secondary/50 rounded p-4 font-mono text-sm whitespace-pre-wrap max-h-96 overflow-auto">
            {currentOutput || "Waiting for output..."}
          </div>
        </div>
      </div>

      {/* Artifacts */}
      {task.artifacts.length > 0 && (
        <div className="border rounded-lg p-4">
          <h3 className="font-semibold mb-4">Deliverables</h3>
          <div className="grid gap-4">
            {task.artifacts.map((artifact) => (
              <ArtifactCard key={artifact.id} artifact={artifact} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
```

### 4.2 TaskForm Component

```tsx
// components/tasks/TaskForm.tsx

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";

const taskSchema = z.object({
  instruction: z.string().min(10, "Please provide more detail about your task"),
  templateSlug: z.string().optional(),
  outputFormat: z
    .enum(["spreadsheet", "document", "markdown", "auto"])
    .default("auto"),
  priority: z.number().default(0),
});

type TaskFormData = z.infer<typeof taskSchema>;

export function TaskForm() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [files, setFiles] = useState<File[]>([]);

  const form = useForm<TaskFormData>({
    resolver: zodResolver(taskSchema),
    defaultValues: {
      instruction: "",
      outputFormat: "auto",
      priority: 0,
    },
  });

  const onSubmit = async (data: TaskFormData) => {
    setIsSubmitting(true);

    try {
      // Upload files first if any
      let uploadedFiles = [];
      if (files.length > 0) {
        uploadedFiles = await api.uploadFiles(files);
      }

      const response = await api.createTask({
        ...data,
        files: uploadedFiles,
      });

      router.push(`/tasks/${response.id}`);
    } catch (error) {
      console.error("Failed to create task:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <div className="space-y-2">
        <label className="text-sm font-medium">
          What do you want to accomplish?
        </label>
        <Textarea
          {...form.register("instruction")}
          placeholder="Research the top 10 project management tools and create a comparison spreadsheet with pricing, key features, and ideal use cases..."
          className="min-h-32 resize-y"
        />
        {form.formState.errors.instruction && (
          <p className="text-sm text-red-500">
            {form.formState.errors.instruction.message}
          </p>
        )}
      </div>

      {/* File Upload */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Attach files (optional)</label>
        <div
          className="border-2 border-dashed rounded-lg p-6 text-center cursor-pointer hover:border-primary/50 transition-colors"
          onClick={() => document.getElementById("file-input")?.click()}
        >
          <input
            id="file-input"
            type="file"
            multiple
            className="hidden"
            onChange={(e) => setFiles(Array.from(e.target.files || []))}
          />
          {files.length > 0 ? (
            <div className="space-y-2">
              {files.map((file, i) => (
                <div key={i} className="text-sm">
                  📎 {file.name} ({formatFileSize(file.size)})
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground">
              Drop files here or click to upload
            </p>
          )}
        </div>
      </div>

      {/* Options Row */}
      <div className="flex gap-4">
        <div className="flex-1 space-y-2">
          <label className="text-sm font-medium">Output format</label>
          <Select
            value={form.watch("outputFormat")}
            onValueChange={(v) => form.setValue("outputFormat", v as any)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Auto-detect</SelectItem>
              <SelectItem value="spreadsheet">Spreadsheet (.xlsx)</SelectItem>
              <SelectItem value="document">Document (.docx)</SelectItem>
              <SelectItem value="markdown">Markdown (.md)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex-1 space-y-2">
          <label className="text-sm font-medium">Priority</label>
          <Select
            value={String(form.watch("priority"))}
            onValueChange={(v) => form.setValue("priority", Number(v))}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0">Normal</SelectItem>
              <SelectItem value="1">High</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Submit */}
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Starting..." : "Start Task →"}
        </Button>
      </div>
    </form>
  );
}
```

### 4.3 API Client

```typescript
// lib/api.ts

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api";

class ApiClient {
  private async request<T>(path: string, options?: RequestInit): Promise<T> {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options?.headers,
      },
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || "Request failed");
    }

    return response.json();
  }

  // Tasks
  async createTask(
    data: TaskSubmission,
  ): Promise<{ id: string; status: string }> {
    return this.request("/tasks", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getTask(id: string): Promise<Task> {
    return this.request(`/tasks/${id}`);
  }

  async getTasks(params?: {
    status?: string;
    limit?: number;
  }): Promise<Task[]> {
    const query = new URLSearchParams(params as any).toString();
    return this.request(`/tasks${query ? `?${query}` : ""}`);
  }

  async cancelTask(id: string): Promise<void> {
    return this.request(`/tasks/${id}`, { method: "DELETE" });
  }

  // Templates
  async getTemplates(): Promise<TaskTemplate[]> {
    return this.request("/templates");
  }

  async getTemplate(slug: string): Promise<TaskTemplate> {
    return this.request(`/templates/${slug}`);
  }

  // Files
  async uploadFiles(files: File[]): Promise<UploadedFile[]> {
    const formData = new FormData();
    files.forEach((file) => formData.append("files", file));

    const response = await fetch(`${API_BASE}/files/upload`, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) throw new Error("Upload failed");
    return response.json();
  }

  async getFileUrl(id: string): Promise<{ url: string }> {
    return this.request(`/files/${id}/url`);
  }

  // Workspace
  async getWorkspaceFiles(): Promise<Artifact[]> {
    return this.request("/workspace/files");
  }

  // User
  async getUser(): Promise<User> {
    return this.request("/user");
  }

  async updateUser(data: Partial<User>): Promise<User> {
    return this.request("/user", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }
}

export const api = new ApiClient();
```

### 4.4 Task Stream Hook

```typescript
// lib/hooks/useTaskStream.ts

"use client";

import { useEffect, useState, useCallback } from "react";
import { Task, TaskStatus } from "@/types";

interface UseTaskStreamResult {
  task: Task | null;
  currentOutput: string;
  isConnected: boolean;
  error: string | null;
}

export function useTaskStream(
  taskId: string,
  initialTask?: Task,
): UseTaskStreamResult {
  const [task, setTask] = useState<Task | null>(initialTask || null);
  const [currentOutput, setCurrentOutput] = useState("");
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!taskId) return;

    const eventSource = new EventSource(`/api/tasks/${taskId}/stream`);

    eventSource.onopen = () => {
      setIsConnected(true);
      setError(null);
    };

    eventSource.addEventListener("status", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) => (prev ? { ...prev, status: data.status } : null));
    });

    eventSource.addEventListener("plan", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) =>
        prev
          ? {
              ...prev,
              plan: data.plan,
              totalSteps: data.plan.steps.length,
              status: "executing",
            }
          : null,
      );
    });

    eventSource.addEventListener("step", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          currentStep: data.stepNumber,
          executionLog: [
            ...prev.executionLog,
            {
              timestamp: new Date().toISOString(),
              stepNumber: data.stepNumber,
              action: data.action,
              status: data.status,
              message: data.description || "",
              tokensUsed: data.tokensUsed,
            },
          ],
        };
      });
    });

    eventSource.addEventListener("output", (e) => {
      const data = JSON.parse(e.data);
      setCurrentOutput((prev) => prev + data.content);
    });

    eventSource.addEventListener("artifact", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) =>
        prev
          ? {
              ...prev,
              artifacts: [...prev.artifacts, data],
            }
          : null,
      );
    });

    eventSource.addEventListener("complete", (e) => {
      const data = JSON.parse(e.data);
      setTask((prev) =>
        prev
          ? {
              ...prev,
              status: "completed",
              artifacts: data.artifacts,
              tokensUsed: data.totalTokens,
              completedAt: new Date().toISOString(),
            }
          : null,
      );
      eventSource.close();
    });

    eventSource.addEventListener("error", (e) => {
      try {
        const data = JSON.parse(e.data);
        setError(data.error);
        setTask((prev) =>
          prev ? { ...prev, status: "failed", errorMessage: data.error } : null,
        );
      } catch {
        setError("Connection lost");
      }
      eventSource.close();
    });

    eventSource.onerror = () => {
      setIsConnected(false);
    };

    return () => {
      eventSource.close();
    };
  }, [taskId]);

  return { task, currentOutput, isConnected, error };
}
```

---

## 5. Styling Guidelines

### 5.1 Color System (Dark Theme Primary)

```css
/* globals.css - extend with these tokens */

:root {
  --background: 10 10 10; /* Near black */
  --foreground: 250 250 250; /* Off white */

  --card: 23 23 23; /* Elevated surface */
  --card-foreground: 250 250 250;

  --primary: 34 197 94; /* Green accent */
  --primary-foreground: 10 10 10;

  --secondary: 39 39 42; /* Muted surface */
  --secondary-foreground: 161 161 170;

  --muted: 39 39 42;
  --muted-foreground: 113 113 122;

  --accent: 34 197 94;
  --accent-foreground: 10 10 10;

  --destructive: 239 68 68;
  --destructive-foreground: 250 250 250;

  --border: 39 39 42;
  --input: 39 39 42;
  --ring: 34 197 94;
}
```

### 5.2 Component Patterns

**Status indicators:**

- Pending: Gray (`text-muted-foreground`)
- Executing: Blue with pulse animation
- Completed: Green (`text-green-500`)
- Failed: Red (`text-red-500`)

**Progress bars:**

- Use `transition-all duration-500 ease-out` for smooth fills
- Color matches status

**Cards:**

- `bg-card border rounded-lg` base
- Hover: `hover:border-primary/50`
- Selected: `border-primary`

---

## 6. Environment Variables

```env
# .env.local

# API
NEXT_PUBLIC_API_URL=https://api.agentbox.ai

# Auth (Clerk)
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_...
CLERK_SECRET_KEY=sk_...
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/
NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/

# Analytics (optional)
NEXT_PUBLIC_PLAUSIBLE_DOMAIN=agentbox.ai
```

---

## 7. Repo Setup Commands

```bash
# Create Next.js app
npx create-next-app@latest agentbox-frontend --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"

cd agentbox-frontend

# Install dependencies
npm install zustand react-hook-form @hookform/resolvers zod lucide-react
npm install @clerk/nextjs

# Install shadcn/ui
npx shadcn@latest init
npx shadcn@latest add button card input textarea select badge dialog dropdown-menu separator skeleton toast

# Create directory structure
mkdir -p src/components/{tasks,templates,workspace,layout,shared}
mkdir -p src/lib/{hooks,stores}
mkdir -p src/types

# Dev
npm run dev
```

---

## 8. Deployment (Cloudflare Pages)

```bash
# Build for Cloudflare
npm run build

# Deploy
npx wrangler pages deploy .next --project-name=agentbox-app

# Or connect to GitHub for auto-deploy:
# 1. Dashboard > Workers & Pages > Create > Connect to Git
# 2. Select repo, set build command: npm run build
# 3. Set output directory: .next
# 4. Add environment variables
```
