import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import Button from '@/components/ui/Button';
import { ZoomIn, ZoomOut, RotateCw, RefreshCw, Check, Move, X } from 'lucide-react';

export interface ImageAdjustModalProps {
  isOpen: boolean;
  imageSrc: string;
  onClose: () => void;
  onConfirm: (croppedImageDataUrl: string) => Promise<void>;
}

export const ImageAdjustModal: React.FC<ImageAdjustModalProps> = ({
  isOpen,
  imageSrc,
  onClose,
  onConfirm,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [aspect, setAspect] = useState<number>(1); // Default to 1:1 (Square - Menu Card)
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [imgNaturalSize, setImgNaturalSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [isProcessing, setIsProcessing] = useState(false);

  const [loadFailed, setLoadFailed] = useState(false);
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const frame = containerRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(() => {
      setFrameSize({ width: frame.clientWidth, height: frame.clientHeight });
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  // Handle Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!isProcessing) onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose, isProcessing]);

  // Read natural image dimensions
  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const target = e.currentTarget;
    const w = target.naturalWidth || target.width;
    const h = target.naturalHeight || target.height;
    if (w && h) {
      setImgNaturalSize({ width: w, height: h });
    }
  };

  // Drag handlers using Pointer Events with Pointer Capture
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    setIsDragging(true);
    setDragStart({
      x: e.clientX - offsetX,
      y: e.clientY - offsetY,
    });
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    e.preventDefault();
    setPan({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  };

  // Touch handlers for pinch-to-zoom
  const touchDistanceRef = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchDistanceRef.current = Math.hypot(dx, dy);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchDistanceRef.current !== null) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const currentDist = Math.hypot(dx, dy);
      const factor = currentDist / touchDistanceRef.current;
      setZoom((prev) => Math.max(1, Math.min(3.5, prev * factor)));
      touchDistanceRef.current = currentDist;
    }
  };

  const handleTouchEnd = () => {
    touchDistanceRef.current = null;
  };

  // Wheel to zoom
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomStep = e.deltaY < 0 ? 0.08 : -0.08;
    setZoom((z) => Math.max(1, Math.min(3.5, +(z + zoomStep).toFixed(2))));
  };

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
    setAspect(1);
  };

  const preferredWidth = aspect === 1 ? 320 : aspect >= 1.5 ? 400 : 360;
  const { width: previewWidth, height: previewHeight } = frameSize;
  // Compute base scale to cover the preview frame at zoom = 1
  const natW = imgNaturalSize.width || 800;
  const natH = imgNaturalSize.height || 600;
  const isRotated90or270 = rotation % 180 !== 0;
  const effectiveW = isRotated90or270 ? natH : natW;
  const effectiveH = isRotated90or270 ? natW : natH;

  const baseScale = Math.max(previewWidth / effectiveW, previewHeight / effectiveH);
  const renderedWidth = Math.round(natW * baseScale);
  const renderedHeight = Math.round(natH * baseScale);

  // Keep the image covering the frame when panning, zooming out or rotating.
  const limitX = Math.max(0, ((isRotated90or270 ? renderedHeight : renderedWidth) * zoom - previewWidth) / 2);
  const limitY = Math.max(0, ((isRotated90or270 ? renderedWidth : renderedHeight) * zoom - previewHeight) / 2);
  const offsetX = Math.max(-limitX, Math.min(limitX, pan.x));
  const offsetY = Math.max(-limitY, Math.min(limitY, pan.y));
  // Crop & Export via HTML5 Canvas
  const handleApply = async () => {
    if (!imageSrc || !containerRef.current) {
      return;
    }

    try {
      setIsProcessing(true);

      const targetWidth = aspect >= 1 ? 800 : Math.round(800 * aspect);
      const targetHeight = Math.round(targetWidth / aspect);
      const k = targetWidth / previewWidth;

      const img = imageRef.current;
      if (!img?.naturalWidth || !previewWidth) throw new Error('Picture is still loading.');

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        throw new Error('Canvas 2D context unavailable');
      }

      // Draw background
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, targetWidth, targetHeight);

      ctx.save();
      // Move to center of canvas + apply scaled pan
      ctx.translate(targetWidth / 2 + offsetX * k, targetHeight / 2 + offsetY * k);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(zoom * k, zoom * k);

      // Draw image centered at origin at exactly renderedWidth x renderedHeight
      ctx.drawImage(
        img,
        -renderedWidth / 2,
        -renderedHeight / 2,
        renderedWidth,
        renderedHeight
      );
      ctx.restore();

      const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      await onConfirm(croppedDataUrl);
      onClose();
    } catch (err) {
      console.error('Failed to crop and export image', err);
      toast.error('Could not save this picture. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 overflow-y-auto">
      {/* Dimmed Blurred Backdrop with smooth fade */}
      <div
        className="fixed inset-0 bg-[#3A0A0F]/70 backdrop-blur-sm cursor-pointer"
        onClick={isProcessing ? undefined : onClose}
        aria-hidden="true"
      />

      {/* High-Z Modal Card */}
      <div
        className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto transform rounded-3xl bg-[#FDF6EC] border border-[#EAD8C0] p-6 sm:p-7 text-left align-middle shadow-2xl z-10"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-[#EAD8C0] mb-4">
          <div>
            <h3 className="text-xl font-black text-[#3A0A0F] tracking-tight">
              Adjust & Frame Food Picture
            </h3>
            <p className="text-xs text-[#6B4F48] mt-0.5">
              Drag to reposition • Scroll or use the slider to zoom in/out
            </p>
          </div>
          <button
            type="button"
            onClick={isProcessing ? undefined : onClose}
            className="rounded-xl p-1.5 text-[#3A0A0F]/60 hover:text-[#3A0A0F] hover:bg-[#EAD8C0]/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5 stroke-[2.2]" />
          </button>
        </div>

        <div className="space-y-4 pt-1">
          {/* Viewport Outer Container */}
          <div className="relative w-full py-4 bg-stone-950 rounded-2xl border-2 border-[#3A0A0F]/20 shadow-inner flex items-center justify-center overflow-hidden select-none">
            {/* Framed Crop Box with Dimmed Outside & Grid Lines */}
            <div
              ref={containerRef}
              style={{ width: `${preferredWidth}px`, maxWidth: '100%', aspectRatio: aspect, touchAction: 'none' }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onWheel={handleWheel}
              className={`relative overflow-hidden rounded-xl border-2 border-white/80 shadow-2xl bg-black ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              {/* The Image Element */}
              {imageSrc && (
                <img
                  ref={imageRef}
                  src={imageSrc}
                  crossOrigin="anonymous"
                  alt="Adjust preview"
                  onLoad={handleImageLoad}
                  onError={() => setLoadFailed(true)}
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: `${renderedWidth}px`,
                    height: `${renderedHeight}px`,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    transform: `translate(-50%, -50%) translate(${offsetX}px, ${offsetY}px) rotate(${rotation}deg) scale(${zoom})`,
                    transformOrigin: 'center center',
                    userSelect: 'none',
                    pointerEvents: 'none',
                    transition: isDragging ? 'none' : 'transform 0.05s ease-out',
                  }}
                />
              )}

              {/* Rule of Thirds Grid Overlay */}
              <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 border border-white/30">
                <div className="border-r border-b border-white/20" />
                <div className="border-r border-b border-white/20" />
                <div className="border-b border-white/20" />
                <div className="border-r border-b border-white/20" />
                <div className="border-r border-b border-white/20" />
                <div className="border-b border-white/20" />
                <div className="border-r border-b border-white/20" />
                <div className="border-r border-b border-white/20" />
                <div className="border-white/20" />
              </div>

              {(loadFailed || !imgNaturalSize.width) && (
                <div className="absolute inset-0 grid place-items-center bg-stone-900 p-4 text-center text-sm text-white">
                  {loadFailed ? 'This picture could not be opened. Choose a JPG, PNG or WebP file.' : 'Loading picture…'}
                </div>
              )}

              {/* Drag helper hint */}
              <div className="absolute bottom-2 left-2 bg-black/60 backdrop-blur-md text-white text-[10px] font-semibold px-2 py-0.5 rounded-md pointer-events-none border border-white/10 flex items-center gap-1">
                <Move className="w-3 h-3 text-[#EAD8C0]" />
                <span>Drag to move</span>
              </div>

              {/* Live Zoom Badge */}
              <div className="absolute top-2 right-2 bg-black/60 backdrop-blur-md text-[#EAD8C0] text-[10px] font-mono font-bold px-2 py-0.5 rounded-md pointer-events-none border border-white/10">
                {Math.round(zoom * 100)}%
              </div>
            </div>
          </div>

          {/* Controls Bar */}
          <div className="p-4 bg-[#FAF4F2] rounded-2xl border border-[#EAD8C0] space-y-3.5">
            {/* Zoom Slider */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-[#3A0A0F] whitespace-nowrap flex items-center gap-1">
                <ZoomIn className="w-3.5 h-3.5" />
                <span>Zoom</span>
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, +(z - 0.1).toFixed(2)))}
                className="p-1.5 rounded-lg hover:bg-[#EAD8C0] text-[#3A0A0F] transition-colors cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.02}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="flex-1 h-2 bg-[#EAD8C0] rounded-lg appearance-none cursor-pointer accent-[#3A0A0F]"
              />
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, +(z + 0.1).toFixed(2)))}
                className="p-1.5 rounded-lg hover:bg-[#EAD8C0] text-[#3A0A0F] transition-colors cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            {/* Aspect Ratio and Rotate Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAD8C0]/70">
              {/* Aspect Ratio Presets */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-[#6B4F48] mr-1">Aspect:</span>
                <button
                  type="button"
                  onClick={() => {
                    setAspect(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className={`text-xs font-bold px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                    aspect === 1
                      ? 'bg-[#3A0A0F] text-white border-[#3A0A0F] shadow-xs'
                      : 'bg-white text-[#3A0A0F] border-[#EAD8C0] hover:bg-[#FAF4F2]'
                  }`}
                >
                  1:1 (Square - Menu Card)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAspect(4 / 3);
                    setPan({ x: 0, y: 0 });
                  }}
                  className={`text-xs font-bold px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                    aspect === 4 / 3
                      ? 'bg-[#3A0A0F] text-white border-[#3A0A0F] shadow-xs'
                      : 'bg-white text-[#3A0A0F] border-[#EAD8C0] hover:bg-[#FAF4F2]'
                  }`}
                >
                  4:3 (Standard)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAspect(16 / 9);
                    setPan({ x: 0, y: 0 });
                  }}
                  className={`text-xs font-bold px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                    aspect === 16 / 9
                      ? 'bg-[#3A0A0F] text-white border-[#3A0A0F] shadow-xs'
                      : 'bg-white text-[#3A0A0F] border-[#EAD8C0] hover:bg-[#FAF4F2]'
                  }`}
                >
                  16:9 (Banner)
                </button>
              </div>

              {/* Rotation & Reset Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRotation((r) => (r + 90) % 360);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="text-xs font-bold text-[#3A0A0F] bg-white hover:bg-[#FAF4F2] border border-[#EAD8C0] px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                  title="Rotate 90 degrees clockwise"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotate</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs font-bold text-[#6B4F48] hover:text-[#3A0A0F] hover:bg-[#EAD8C0]/30 px-2.5 py-1.5 rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                  title="Reset zoom and position"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          </div>

          {/* Modal Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAD8C0]">
            <Button type="button" variant="ghost" onClick={isProcessing ? undefined : onClose} disabled={isProcessing}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={loadFailed || !imgNaturalSize.width || !previewWidth}
              onClick={handleApply}
              isLoading={isProcessing}
              leftIcon={<Check className="w-4 h-4" />}
              className="font-bold shadow-md shadow-[#3A0A0F]/20 px-6 cursor-pointer"
            >
              Apply & Save Picture
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ImageAdjustModal;
