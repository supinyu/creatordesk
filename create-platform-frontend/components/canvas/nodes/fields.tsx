"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** 节点内的紧凑表单控件。全部带 nodrag，避免在节点内操作时拖动节点。 */

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("grid gap-1 text-[0.7rem] text-muted-foreground", className)}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function NodeTextarea({
  value,
  onChange,
  placeholder,
  rows = 4,
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
}) {
  return (
    <div className="grid gap-0.5">
      <textarea
        className="nodrag nowheel w-full resize-y rounded-md border bg-background px-2 py-1.5 text-xs leading-relaxed text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
        value={value}
        rows={rows}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {maxLength ? (
        <span className="justify-self-end text-[0.65rem] text-muted-foreground">
          {value.length}/{maxLength}
        </span>
      ) : null}
    </div>
  );
}

export function NodeSelect<T extends string | number>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <select
      className="nodrag h-7 w-full rounded-md border bg-background px-1.5 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
      value={String(value)}
      disabled={disabled}
      onChange={(event) => {
        const raw = event.target.value;
        const match = options.find((option) => String(option.value) === raw);
        if (match) onChange(match.value);
      }}
    >
      {options.map((option) => (
        <option key={String(option.value)} value={String(option.value)}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function NodeCheckbox({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <label className="nodrag flex items-center gap-1.5 text-xs">
      <input
        type="checkbox"
        className="size-3.5 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

export function NodeRange({
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="range"
        className="nodrag h-1 flex-1 accent-primary"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="w-9 text-right text-xs tabular-nums text-foreground">
        {format ? format(value) : value}
      </span>
    </div>
  );
}
