import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, PanelLeftOpen, Settings } from 'lucide-react';
import { Squircle } from './Squircle';

export interface TopBarProps {
  sidebarCollapsed: boolean;
  chatTitle: string | null;
  mockMode: boolean;
  onExpandSidebar: () => void;
  onOpenSettings: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  sidebarCollapsed,
  chatTitle,
  mockMode,
  onExpandSidebar,
  onOpenSettings,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="kz-topbar">
      <div className="kz-topbar-left">
        {sidebarCollapsed ? (
          <Squircle
            as="button"
            type="button"
            inline
            cornerRadius={8}
            className="kz-icon-btn"
            onClick={onExpandSidebar}
            title="Show sidebar"
            aria-label="Show sidebar"
          >
            <PanelLeftOpen size={16} />
          </Squircle>
        ) : null}

        <div className="kz-model-wrap" ref={menuRef}>
          <Squircle
            as="button"
            type="button"
            inline
            cornerRadius={8}
            className="kz-model-trigger"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <span>Hoshi</span>
            <ChevronDown size={14} style={{ color: 'var(--color-text-secondary)' }} />
          </Squircle>

          {menuOpen ? (
            <Squircle
              cornerRadius={14}
              borderColor="var(--color-border)"
              className="kz-model-popover"
              role="menu"
              aria-label="Model selection"
            >
              <Squircle cornerRadius={10} className="kz-model-option" role="menuitemradio" aria-checked="true">
                <div>
                  <div className="kz-model-name">Hoshi</div>
                  <div className="kz-model-desc">
                    Clear, warm, and concise. Use “Think longer” for tougher questions.
                  </div>
                </div>
                <Check size={16} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 2 }} />
              </Squircle>
              <div className="kz-model-foot">Built with NVIDIA Nemotron</div>
            </Squircle>
          ) : null}
        </div>

        {chatTitle ? (
          <span className="kz-topbar-title" title={chatTitle}>
            {chatTitle}
          </span>
        ) : null}
      </div>

      <div className="kz-topbar-right">
        {mockMode ? (
          <Squircle cornerRadius={8} inline className="kz-mock-pill">
            Local preview
          </Squircle>
        ) : null}
        <Squircle
          as="button"
          type="button"
          inline
          cornerRadius={8}
          className="kz-icon-btn"
          onClick={onOpenSettings}
          title="Settings"
          aria-label="Settings"
        >
          <Settings size={16} />
        </Squircle>
      </div>
    </header>
  );
};
