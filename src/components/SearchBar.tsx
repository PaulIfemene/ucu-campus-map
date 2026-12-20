import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { getTagTypeMeta, type CampusTag } from "../types/tags";
import { TagIcon } from "./TagIcon";

interface SearchBarProps {
  tags: CampusTag[];
  onSelectTag: (tag: CampusTag) => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({ tags, onSelectTag }) => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tags.slice(0, 6);
    return tags
      .filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.type.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [query, tags]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, []);

  const choose = (tag: CampusTag) => {
    setQuery(tag.name);
    setOpen(false);
    onSelectTag(tag);
  };

  return (
    <div ref={wrapRef} className="map-search-wrap" role="search" aria-label="Search UCU campus places">
      <div className="map-search-box">
        <Search size={16} className="map-search-icon" />
        <input
          type="text"
          className="map-search-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIdx((i) => Math.min(results.length - 1, i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIdx((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter" && results[activeIdx]) {
              e.preventDefault();
              choose(results[activeIdx]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder="Search places, offices, sports, Wi-Fi..."
          aria-label="Search campus tags by name, type, or description"
        />
        {query && (
          <button
            type="button"
            className="map-search-clear"
            onClick={() => {
              setQuery("");
              setOpen(true);
            }}
            aria-label="Clear search"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open && (
        <div className="map-search-dropdown" role="listbox">
          {results.length === 0 ? (
            <div className="search-empty">No matching campus locations found.</div>
          ) : (
            results.map((tag, idx) => {
              const meta = getTagTypeMeta(tag.type);
              return (
                <button
                  key={tag.id}
                  type="button"
                  role="option"
                  aria-selected={idx === activeIdx}
                  className={`search-result-row ${idx === activeIdx ? "active" : ""}`}
                  onClick={() => choose(tag)}
                >
                  <span className="search-row-icon" style={{ backgroundColor: meta.color }}>
                    <TagIcon name={tag.icon || meta.icon} size={13} />
                  </span>
                  <span className="search-row-text">
                    <span className="search-row-title">{tag.name}</span>
                    <span className="search-row-sub">
                      {tag.type || "Location"}
                      {tag.description ? ` · ${tag.description}` : ""}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
