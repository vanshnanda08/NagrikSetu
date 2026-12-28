"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { workHref } from "@/lib/navigation";

export function workQueueSort(value: string | null) {
  return value === "oldest" || value === "priority" ? value : "newest";
}

export function QueueSortControl({ disabled = false }: { disabled?: boolean }) {
  const params = useSearchParams();
  const router = useRouter();

  return (
    <label className="work-sort">
      <span>Sort by</span>
      <select
        value={workQueueSort(params.get("sort"))}
        disabled={disabled}
        onChange={event => router.push(workHref(params.toString(), {
          sort: event.target.value, queueOffset: null, boardOffset: null, issue: null,
        }), { scroll: false })}
      >
        <option value="newest">Newest first</option>
        <option value="oldest">Oldest first</option>
        <option value="priority">Most urgent first</option>
      </select>
    </label>
  );
}
