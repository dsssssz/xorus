import React, { useEffect, useMemo, useRef, useState } from "react";
import { CategoryIcon, Icon, plural, rub } from "./ui";
import { searchItems, type TaskHit } from "./taskSearch";

export type SortKey = "new" | "price" | "cheap" | "fast";

type CmdItem = {
  id: string;
  group: "Действия" | "Категории" | "Задачи";
  label: string;
  meta?: string;
  price?: string;
  cat?: string;
  icon?: string;
  run: () => void;
};

export function CommandPalette(p: {
  open: boolean;
  onClose: () => void;
  tasks: TaskHit[];
  cats: string[];
  services: boolean;
  sort: SortKey;
  onSelectCat: (c: string) => void;
  onSort: (s: SortKey) => void;
  onOpenFilters: () => void;
  canCreate:boolean;
  onCreateTask: () => void;
}) {
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!p.open) return;
    setQ("");
    setIdx(0);
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [p.open]);

  const items = useMemo<CmdItem[]>(() => {
    const query = q.trim().toLowerCase();
    const actions: CmdItem[] = [
      {
        id: "act-create",
        group: "Действия",
        label: "Разместить задачу",
        meta: "Создать новое задание",
        icon: "plus",
        run: () => { p.onClose(); p.onCreateTask(); },
      },
      {
        id: "act-switch",
        group: "Действия",
        label: p.services ? "Перейти к задачам" : "Перейти к услугам",
        meta: p.services ? "Лента задач" : "Каталог услуг",
        icon: p.services ? "case" : "grid",
        run: () => { p.onClose(); location.hash = p.services ? "#/" : "#/services"; },
      },
      {
        id: "act-filters",
        group: "Действия",
        label: "Открыть фильтры",
        meta: "Срок, бюджет, без опыта",
        icon: "filter",
        run: () => { p.onClose(); p.onOpenFilters(); },
      },
      {
        id: "sort-new",
        group: "Действия",
        label: "Сортировка: Новые",
        meta: p.sort === "new" ? "Выбрано" : "Сначала свежие",
        icon: "spark",
        run: () => { p.onSort("new"); p.onClose(); },
      },
      {
        id: "sort-price",
        group: "Действия",
        label: "Сортировка: Выше бюджет",
        meta: p.sort === "price" ? "Выбрано" : "От дорогих к доступным",
        icon: "spark",
        run: () => { p.onSort("price"); p.onClose(); },
      },
      {
        id: "sort-cheap",
        group: "Действия",
        label: "Сортировка: Дешевле",
        meta: p.sort === "cheap" ? "Выбрано" : "От 500 ₽ и выше",
        icon: "spark",
        run: () => { p.onSort("cheap"); p.onClose(); },
      },
      {
        id: "sort-fast",
        group: "Действия",
        label: "Сортировка: Сначала короткие",
        meta: p.sort === "fast" ? "Выбрано" : "Короткие сроки первыми",
        icon: "spark",
        run: () => { p.onSort("fast"); p.onClose(); },
      },
    ];

    if(!p.canCreate)actions.splice(actions.findIndex(item=>item.id==="act-create"),1);
    const catItems: CmdItem[] = ["", ...p.cats].map((c) => ({
      id: "cat-" + (c || "all"),
      group: "Категории" as const,
      label: c || "Все категории",
      meta: "Показать раздел",
      cat: c,
      run: () => { p.onSelectCat(c); p.onClose(); },
    }));

    const matchedTasks = (query ? searchItems(p.tasks, q) : p.tasks).slice(0, query ? 8 : 5);
    const taskItems: CmdItem[] = matchedTasks.map((t) => ({
      id: "task-" + t.id,
      group: "Задачи",
      label: t.title,
      meta: `${t.cat} · ${t.days} ${plural(t.days, "день", "дня", "дней")}`,
      price: rub(t.price),
      cat: t.cat,
      run: () => { p.onClose(); location.hash = "#/task/" + t.id; },
    }));

    if (!query) {
      return [...taskItems, ...actions.slice(0, 3), ...catItems];
    }
    const matchText = (it: CmdItem) =>
      it.label.toLowerCase().includes(query) || (it.meta || "").toLowerCase().includes(query);
    return [
      ...taskItems,
      ...actions.filter(matchText),
      ...catItems.filter(matchText),
    ];
  }, [q, p.tasks, p.cats, p.services, p.sort, p.canCreate]);

  useEffect(() => {
    setIdx((prev) => (items.length ? Math.min(prev, items.length - 1) : 0));
  }, [items.length]);

  useEffect(() => {
    if (!p.open) return;
    const active = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    active?.scrollIntoView({ block: "nearest" });
  }, [idx, p.open]);

  if (!p.open) return null;

  let lastGroup = "";
  return (
    <div
      className="cmdk-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Быстрый поиск и команды"
      onMouseDown={(e) => { if (e.target === e.currentTarget) p.onClose(); }}
    >
      <div className="cmdk-box">
        <div className="cmdk-head">
          <Icon n="search" s={18} />
          <input
            ref={inputRef}
            className="cmdk-input"
            value={q}
            onChange={(e) => { setQ(e.target.value); setIdx(0); }}
            placeholder="Найти задачу, категорию или действие..."
            aria-label="Быстрый поиск и команды"
            autoComplete="off"
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Escape") { e.preventDefault(); p.onClose(); }
              else if (e.key === "ArrowDown" && items.length) {
                e.preventDefault();
                setIdx((i) => (i + 1) % items.length);
              } else if (e.key === "ArrowUp" && items.length) {
                e.preventDefault();
                setIdx((i) => (i <= 0 ? items.length - 1 : i - 1));
              } else if (e.key === "Enter" && items[idx]) {
                e.preventDefault();
                items[idx].run();
              }
            }}
          />
          <button type="button" className="cmdk-esc" onClick={p.onClose} aria-label="Закрыть">Esc</button>
        </div>
        <div className="cmdk-list" ref={listRef} role="listbox">
          {items.length ? items.map((it, i) => {
            const showGroup = it.group !== lastGroup;
            lastGroup = it.group;
            return (
              <React.Fragment key={it.id}>
                {showGroup && <div className="cmdk-group">{it.group}</div>}
                <button
                  type="button"
                  role="option"
                  aria-selected={idx === i}
                  className={"cmdk-item" + (idx === i ? " on" : "")}
                  onMouseEnter={() => setIdx(i)}
                  onClick={it.run}
                >
                  <span className="cmdk-ico">
                    {it.group === "Категории" || it.group === "Задачи"
                      ? <CategoryIcon name={it.cat || undefined} />
                      : <Icon n={it.icon || "spark"} s={16} />}
                  </span>
                  <span className="cmdk-text">
                    <b>{it.label}</b>
                    {it.meta && <small>{it.meta}</small>}
                  </span>
                  {it.price && <strong className="cmdk-price num">{it.price}</strong>}
                </button>
              </React.Fragment>
            );
          }) : <div className="cmdk-empty">Ничего не найдено. Попробуй другой запрос.</div>}
        </div>
        <div className="cmdk-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> выбор</span>
          <span><kbd>↵</kbd> открыть</span>
          <span><kbd>Esc</kbd> закрыть</span>
        </div>
      </div>
    </div>
  );
}
