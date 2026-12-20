import React, { useMemo, useState } from "react";
import type { AuthState, GeneralSettings } from "../types/settings";
import type { AppMode, CampusTag } from "../types/tags";
import { AdminLoginModal } from "./AdminLoginModal";

interface HeroSectionProps {
  tags: CampusTag[];
  settings: GeneralSettings;
  auth: AuthState;
  onAdminAuthenticated: (username: string) => void;
  onEnterMap: (mode: AppMode, initialTag?: CampusTag) => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  tags,
  settings,
  auth,
  onAdminAuthenticated,
  onEnterMap,
}) => {
  const [query, setQuery] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return tags
      .filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.type.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [query, tags]);

  const quickPlaces = useMemo(() => {
    const preferred = [
      { label: "Library", match: "library" },
      { label: "Sports Courts", match: "sport" },
      { label: "Running Track", match: "track" },
      { label: "Bishop Tucker", match: "tucker" },
      { label: "Main Gate", match: "gate" },
    ];
    return preferred.map((p) => ({
      label: p.label,
      tag: tags.find((t) => t.name.toLowerCase().includes(p.match)),
    }));
  }, [tags]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    if (matches.length > 0) {
      onEnterMap("viewer", matches[0]);
    } else {
      onEnterMap("viewer");
    }
  };

  return (
    <section className="hero" aria-label="UCU Interactive 3D Campus Map Hero">
      <div
        className="hero-bg"
        role="img"
        aria-label="Aerial view of Uganda Christian University sports courts and campus"
      />
      <div className="hero-overlay" aria-hidden="true" />

      {/* Top Bar: Uploaded UCU Logo (Top Left) + Guest View & Students/Staff Login (Top Right) */}
      <header className="hero-header">
        <div className="hero-container header-inner">
          <a
            href="/"
            className="brand-logo"
            onClick={(e) => {
              e.preventDefault();
            }}
            aria-label="Uganda Christian University Campus Map Home"
          >
            <img
              src="/assets/ucu-logo.png"
              alt="Uganda Christian University: A Centre of Excellence in the Heart of Africa"
              className="brand-logo-img"
            />
          </a>

          <nav className="header-actions" aria-label="Portal Access">
            <button
              type="button"
              className="nav-btn nav-btn-guest"
              onClick={() => onEnterMap("viewer")}
            >
              <svg className="btn-icon" viewBox="0 0 576 512" fill="currentColor" aria-hidden="true">
                <path d="M288 32c-80.8 0-145.5 36.8-192.6 80.6C48.6 156 17.3 208 2.5 243.7c-3.3 7.9-3.3 16.7 0 24.6C17.3 304 48.6 356 95.4 399.4C142.5 443.2 207.2 480 288 480s145.5-36.8 192.6-80.6c46.8-43.5 78.1-95.4 93-131.1c3.3-7.9 3.3-16.7 0-24.6c-14.9-35.7-46.2-87.7-93-131.1C433.5 68.8 368.8 32 288 32zM144 256a144 144 0 1 1 288 0 144 144 0 1 1 -288 0zm144-64c0 35.3-28.7 64-64 64c-7.1 0-13.9-1.2-20.3-3.3c-5.5-1.8-11.9 1.6-11.7 7.4c.3 6.9 1.3 13.8 3.2 20.7c13.7 51.2 66.4 81.6 117.6 67.9s81.6-66.4 67.9-117.6c-11.1-41.5-47.8-69.4-88.6-71.1c-5.8-.2-9.2 6.1-7.4 11.7c2.1 6.4 3.3 13.2 3.3 20.3z" />
              </svg>
              <span>Guest View</span>
            </button>

            <button
              type="button"
              className="nav-btn nav-btn-login"
              onClick={() => {
                if (auth.authenticated) {
                  onEnterMap("admin");
                } else {
                  setLoginOpen(true);
                }
              }}
            >
              <svg className="btn-icon" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">
                <path d="M217.9 105.9L340.7 228.7c7.2 7.2 11.3 17.1 11.3 27.3s-4.1 20.1-11.3 27.3L217.9 406.1c-6.4 6.4-15 9.9-24 9.9c-18.7 0-33.9-15.2-33.9-33.9l0-62.1L32 320c-17.7 0-32-14.3-32-32l0-64c0-17.7 14.3-32 32-32l128 0 0-62.1c0-18.7 15.2-33.9 33.9-33.9c9 0 17.6 3.6 24 9.9zM352 416l64 0c17.7 0 32-14.3 32-32l0-256c0-17.7-14.3-32-32-32l-64 0c-17.7 0-32-14.3-32-32s14.3-32 32-32l64 0c53 0 96 43 96 96l0 256c0 53-43 96-96 96l-64 0c-17.7 0-32-14.3-32-32s14.3-32 32-32z" />
              </svg>
              <span>{auth.authenticated ? "Admin Dashboard" : "Students/Staff Login"}</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Main Centered Hero Content */}
      <main className="hero-main">
        <div className="hero-container hero-center">
          <div className="domain-pill">
            <span className="pill-dot" aria-hidden="true" />
            <span className="pill-domain">{settings.domainLabel}</span>
            <span className="pill-sep" aria-hidden="true">
              &middot;
            </span>
            <span className="pill-label">Interactive 3D Campus Map</span>
          </div>

          <h1 className="hero-title">{settings.heroHeadline}</h1>

          <p className="hero-subtitle">{settings.heroSubtitle}</p>

          <div className="hero-card">
            <form className="hero-search-form" onSubmit={handleSearchSubmit} autoComplete="off">
              <div className="hero-input-wrap">
                <svg className="hero-input-icon" viewBox="0 0 384 512" fill="currentColor" aria-hidden="true">
                  <path d="M215.7 499.2C267 435 384 279.4 384 192C384 86 298 0 192 0S0 86 0 192c0 87.4 117 243 168.3 307.2c12.3 15.3 35.1 15.3 47.4 0zM192 128a64 64 0 1 1 0 128 64 64 0 1 1 0-128z" />
                </svg>
                <input
                  type="text"
                  className="hero-search-input"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  placeholder="Search buildings, lecture halls, courts, or facilities..."
                  aria-label="Search UCU campus locations"
                />
                {showSuggestions && matches.length > 0 && (
                  <ul className="hero-suggestions" role="listbox">
                    {matches.map((tag) => (
                      <li
                        key={tag.id}
                        className="hero-suggestion-item"
                        role="option"
                        onClick={() => {
                          setShowSuggestions(false);
                          onEnterMap("viewer", tag);
                        }}
                      >
                        <span className="suggestion-name">{tag.name}</span>
                        <span className="suggestion-cat">{tag.type || "Location"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <button type="submit" className="hero-cta-btn">
                <span>EXPLORE 3D MAP</span>
                <svg className="cta-chevron" viewBox="0 0 320 512" fill="currentColor" aria-hidden="true">
                  <path d="M278.6 233.4c12.5 12.5 12.5 32.8 0 45.3l-160 160c-12.5 12.5-32.8 12.5-45.3 0s-12.5-32.8 0-45.3L210.7 256 73.4 118.6c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0l160 160z" />
                </svg>
              </button>
            </form>

            <div className="quick-places" aria-label="Quick campus locations">
              <span className="quick-label">Quick locate:</span>
              <div className="quick-chips">
                {quickPlaces.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className="place-chip"
                    onClick={() => onEnterMap("viewer", item.tag)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="hero-meta" aria-label="Campus map highlights">
            <div className="meta-item">
              <span>91 Modeled Buildings</span>
            </div>
            <span className="meta-divider" aria-hidden="true" />
            <div className="meta-item">
              <span>360&deg; &amp; Photo Tours</span>
            </div>
            <span className="meta-divider" aria-hidden="true" />
            <div className="meta-item">
              <span>Downloadable Top-View PDF</span>
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Footer: Reference Copyright Position */}
      <footer className="hero-footer">
        <div className="hero-container footer-inner">
          <p className="copyright">{settings.copyrightText}</p>
          <p className="footer-location">
            Mukono Main Campus &middot; 0&deg;21&prime;27&Prime;N 32&deg;44&prime;25&Prime;E
          </p>
        </div>
      </footer>

      {/* Secure Server-Authenticated Admin Login Modal */}
      {loginOpen && (
        <AdminLoginModal
          onSuccess={(username) => {
            setLoginOpen(false);
            onAdminAuthenticated(username);
          }}
          onContinueAsGuest={() => onEnterMap("viewer")}
          onClose={() => setLoginOpen(false)}
        />
      )}
    </section>
  );
};
