"use client";

/**
 * Champ d'étiquettes de la médiathèque (Table lumineuse) : pastilles `tl-tag` + saisie + liste de suggestions (`tl-menu`),
 * et filtre par étiquettes (puce + fenêtre flottante à cases, `tl-popover--checks`).
 * Mêmes règles que le champ de l'éditeur (`TagInput`) : nettoyage, longueur, limite par fichier, tri des suggestions.
 */
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { cleanTagLabel, MAX_TAGS_PER_MEDIA, rankTags, tagKey, tagLabelProblem, type TagOption } from "@/lib/tag-key";

const Ico = ({ d }: { d: string[] }) => (
  <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((p) => (
      <path key={p} d={p} />
    ))}
  </svg>
);
const X = ["M6 6l12 12M18 6L6 18"];
const TAG = ["M3 12V4h8l9 9-8 8z", "M7.5 8h.01"];

export default function TagField({
  label,
  value,
  onChange,
  options,
  mode = "edit",
  placeholder,
  help,
  hideLabel = false,
  max = MAX_TAGS_PER_MEDIA,
}: {
  label: string;
  value: string[];
  onChange: (next: string[]) => void;
  options: TagOption[];
  /** `filter` : on ne choisit que parmi les étiquettes connues (pas de création). */
  mode?: "edit" | "filter";
  placeholder?: string;
  help?: string;
  hideLabel?: boolean;
  max?: number;
}) {
  const t = useTranslations("fields");
  const tm = useTranslations("media");
  const id = useId();
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const chosen = useMemo(() => new Set(value.map(tagKey)), [value]);
  const items = useMemo(() => {
    const ranked = rankTags(options, input).filter((o) => !chosen.has(tagKey(o.label)));
    const typed = cleanTagLabel(input);
    const list: { key: string; label: string; count: number; create: boolean }[] = ranked.map((o) => ({ key: tagKey(o.label), label: o.label, count: o.count ?? 0, create: false }));
    if (mode === "edit" && typed && !chosen.has(tagKey(typed)) && !ranked.some((r) => tagKey(r.label) === tagKey(typed))) list.unshift({ key: "__create__", label: typed, count: 0, create: true });
    return list;
  }, [options, input, chosen, mode]);

  useEffect(() => {
    if (!input.trim()) return;
    const timer = setTimeout(() => setAnnounce(t("suggestions", { count: items.filter((i) => !i.create).length })), 400);
    return () => clearTimeout(timer);
  }, [items, input, t]);

  const add = (raw: string) => {
    const clean = cleanTagLabel(raw);
    if (!clean) return;
    const problem = tagLabelProblem(clean);
    if (problem) return setError(problem);
    if (chosen.has(tagKey(clean))) return setInput("");
    if (mode === "edit" && value.length >= max) return setError(t("tagsMaxPerFile", { max }));
    setError(null);
    setInput("");
    setActive(0);
    onChange([...value, clean]);
    setAnnounce(t("tagAdded", { tag: clean }));
  };
  const remove = (tag: string) => {
    onChange(value.filter((v) => tagKey(v) !== tagKey(tag)));
    setAnnounce(t("tagRemoved", { tag }));
    inputRef.current?.focus();
  };

  const listId = `${id}-list`;
  const shown = open && (items.length > 0 || input.trim() !== "");
  return (
    <div className="tl-field mt-field">
      <label className={hideLabel ? "tl-sr" : "tl-label"} htmlFor={`${id}-in`}>
        {label}
      </label>
      <div className="mt-tagwrap">
        <div className="tl-tags" onClick={(e) => e.target === e.currentTarget && inputRef.current?.focus()} aria-invalid={error ? true : undefined}>
          {value.map((v) => (
            <span key={tagKey(v)} className="tl-tag">
              {v}
              <button type="button" aria-label={t("removeTag", { tag: v })} onClick={() => remove(v)}>
                <Ico d={X} />
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            id={`${id}-in`}
            className="tl-tags__input"
            role="combobox"
            aria-expanded={shown}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={shown && items[active] ? `${id}-o${active}` : undefined}
            autoComplete="off"
            placeholder={placeholder ?? tm("addTagPlaceholder")}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setActive(0);
              setOpen(true);
              setError(null);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 120)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setOpen(true);
                setActive((a) => Math.min(items.length - 1, a + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                const pick = items[active];
                if (pick && (open || mode === "filter")) add(pick.label);
                else if (mode === "edit") add(input);
              } else if (e.key === "Escape" && open) {
                e.stopPropagation();
                setOpen(false);
              } else if (e.key === "Backspace" && !input && value.length) {
                remove(value[value.length - 1]);
              }
            }}
          />
        </div>
        {shown && (
          <ul className="tl-menu mt-suggest" id={listId} role="listbox" aria-label={label}>
            {items.length === 0 ? (
              <li className="tl-menu__label" role="presentation">
                {mode === "filter" ? t("noTagMatch") : t("noTagYet")}
              </li>
            ) : (
              items.map((o, i) => (
                <li key={o.key} id={`${id}-o${i}`} role="option" aria-selected={i === active} className={`tl-menu__item${o.create ? " tl-menu__item--create" : ""}${i === active ? " is-hover" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => add(o.label)}>
                  {o.create ? (
                    t("createTagText", { tag: o.label })
                  ) : (
                    <>
                      {o.label}
                      {o.count > 0 && <span className="tl-meta"> · {o.count}</span>}
                    </>
                  )}
                </li>
              ))
            )}
          </ul>
        )}
      </div>
      {error ? (
        <span className="tl-field__error" role="alert">
          {error}
        </span>
      ) : (
        help && <span className="tl-field__help">{help}</span>
      )}
      <span className="tl-sr" role="status" aria-live="polite" aria-atomic="true">
        {announce}
      </span>
    </div>
  );
}

/** Puce « Filtrer par étiquettes » + fenêtre flottante à cases : toutes les étiquettes cochées doivent être posées sur le média. */
export function TagFilter({ value, onChange, options }: { value: string[]; onChange: (v: string[]) => void; options: TagOption[] }) {
  const tm = useTranslations("media");
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const chosen = new Set(value.map(tagKey));
  const shown = rankTags(options, q);
  return (
    <span
      className="mt-filter"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button ref={trigger} type="button" className="tl-chip" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} aria-pressed={value.length > 0 ? true : undefined} onClick={() => setOpen((o) => !o)} data-testid="tag-filter">
        <Ico d={TAG} />
        {tm("filterByTags")}
        {value.length > 0 && <span className="tl-count">{value.length}</span>}
      </button>
      {open && (
        <div className="tl-popover tl-popover--checks mt-filter__pop" id={id} role="dialog" aria-label={tm("filterByTags")}>
          <p className="tl-popover__title">{tm("filterByTags")}</p>
          <input className="tl-input" type="search" autoFocus placeholder={tm("searchTagPlaceholder")} aria-label={tm("searchTag")} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="tl-popover__list">
            {shown.length === 0 ? (
              <p className="tl-meta">{tm("noTagMatch")}</p>
            ) : (
              shown.map((o) => (
                <label key={tagKey(o.label)} className="tl-check">
                  <input
                    type="checkbox"
                    checked={chosen.has(tagKey(o.label))}
                    onChange={(e) => onChange(e.target.checked ? [...value, o.label] : value.filter((v) => tagKey(v) !== tagKey(o.label)))}
                  />
                  <span>
                    {o.label} <span className="tl-meta">· {o.count ?? 0}</span>
                  </span>
                </label>
              ))
            )}
          </div>
          <span className="tl-meta">{tm("filterAllHelp")}</span>
          <div className="tl-popover__foot">
            <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" disabled={value.length === 0} onClick={() => onChange([])}>
              {tm("clearAll")}
            </button>
            <button type="button" className="tl-btn tl-btn--sm" onClick={() => setOpen(false)}>
              {tm("closeFilter")}
            </button>
          </div>
        </div>
      )}
    </span>
  );
}
