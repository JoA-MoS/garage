import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

type Draw = (
  context: CanvasRenderingContext2D,
  size: { width: number; height: number },
) => void;

/**
 * Draws on a canvas after each render, and when its size on the page changes.
 * `draw` gets sizes in pixels of the page; the picture is as sharp as the screen.
 */
export function useCanvas(draw: Draw): RefObject<HTMLCanvasElement> {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(draw);
  const redraw = useCallback(() => {
    const context = canvas.current?.getContext('2d');
    if (!canvas.current || !context) return;
    const { clientWidth: width, clientHeight: height } = canvas.current;
    const density = window.devicePixelRatio || 1;
    const sharpWidth = Math.round(width * density);
    const sharpHeight = Math.round(height * density);
    if (canvas.current.width !== sharpWidth) canvas.current.width = sharpWidth;
    if (canvas.current.height !== sharpHeight) {
      canvas.current.height = sharpHeight;
    }
    context.setTransform(density, 0, 0, density, 0, 0);
    context.clearRect(0, 0, width, height);
    latest.current(context, { width, height });
  }, []);

  useLayoutEffect(() => {
    latest.current = draw;
    redraw();
  });
  useEffect(() => {
    if (!canvas.current) return;
    const observer = new ResizeObserver(redraw);
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, [redraw]);
  return canvas;
}
