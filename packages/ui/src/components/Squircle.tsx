import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getSvgPath } from 'figma-squircle';

export interface SquircleProps extends React.HTMLAttributes<HTMLElement> {
  cornerRadius?: number;
  cornerSmoothing?: number;
  borderColor?: string;
  borderWidth?: number;
  inline?: boolean;
  as?: 'div' | 'section' | 'aside' | 'article' | 'button' | 'header' | 'nav' | 'form';
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
}

/**
 * Renders continuous (G2) squircle corners identically across Chromium and WebKit
 * using `figma-squircle` (`getSvgPath`) + `ResizeObserver` + CSS `clip-path: path(...)`.
 * Plain `border-radius` is intentionally NOT used.
 */
export const Squircle = React.forwardRef<HTMLElement, SquircleProps>(
  function Squircle(
    {
      cornerRadius = 12,
      cornerSmoothing = 0.6,
      borderColor,
      borderWidth = 1,
      inline = false,
      as = 'div',
      className = '',
      style,
      children,
      ...rest
    },
    forwardedRef,
  ) {
    const innerRef = useRef<HTMLElement | null>(null);
    const [size, setSize] = useState<{ width: number; height: number }>({
      width: 0,
      height: 0,
    });

    const setRefs = (node: HTMLElement | null) => {
      innerRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        (forwardedRef as React.MutableRefObject<HTMLElement | null>).current = node;
      }
    };

    useEffect(() => {
      const el = innerRef.current;
      if (!el) return;

      const update = () => {
        const rect = el.getBoundingClientRect();
        const width = Math.round(rect.width * 10) / 10;
        const height = Math.round(rect.height * 10) / 10;
        setSize((prev) =>
          prev.width === width && prev.height === height ? prev : { width, height },
        );
      };

      update();

      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    const pathData = useMemo(() => {
      if (size.width <= 0 || size.height <= 0) return '';
      const clampedRadius = Math.min(
        cornerRadius,
        size.width / 2,
        size.height / 2,
      );
      return getSvgPath({
        width: size.width,
        height: size.height,
        cornerRadius: clampedRadius,
        cornerSmoothing,
      });
    }, [size.width, size.height, cornerRadius, cornerSmoothing]);

    const mergedStyle: React.CSSProperties = pathData
      ? {
          ...style,
          clipPath: `path('${pathData}')`,
          WebkitClipPath: `path('${pathData}')`,
        }
      : { ...style };

    const cls = `kz-squircle${inline ? ' kz-squircle-inline' : ''}${className ? ` ${className}` : ''}`;

    const Component = as as React.ElementType;

    return (
      <Component
        ref={setRefs}
        className={cls}
        style={mergedStyle}
        data-squircle={cornerRadius}
        {...rest}
      >
        {children}
        {borderColor && pathData ? (
          <svg
            aria-hidden="true"
            className="kz-squircle-border"
            viewBox={`0 0 ${size.width} ${size.height}`}
            preserveAspectRatio="none"
          >
            <path
              d={pathData}
              fill="none"
              stroke={borderColor}
              strokeWidth={borderWidth * 2}
            />
          </svg>
        ) : null}
      </Component>
    );
  },
);
