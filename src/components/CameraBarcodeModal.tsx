import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { CameraOff, Loader2, X } from 'lucide-react';
import { useSettings } from '../contexts/SettingsContext';

interface CameraBarcodeModalProps {
  onScan: (code: string) => void;
  onClose: () => void;
}

export function CameraBarcodeModal({ onScan, onClose }: CameraBarcodeModalProps) {
  const { t } = useSettings();
  const videoRef = useRef<HTMLVideoElement>(null);
  const handledRef = useRef(false);
  const [starting, setStarting] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    let controls: IScannerControls | null = null;
    const reader = new BrowserMultiFormatReader();

    const startScanner = async () => {
      if (!navigator.mediaDevices?.getUserMedia || !videoRef.current) {
        if (active) {
          setErrorMsg(t('ord_scan_cam_err'));
          setStarting(false);
        }
        return;
      }

      try {
        const res = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: 'environment' } } },
          videoRef.current,
          (result) => {
            if (!active || handledRef.current) return;
            const text = result?.getText()?.trim();
            if (text) {
              handledRef.current = true;
              onScan(text);
            }
          }
        );

        if (!active) {
          res.stop();
          return;
        }
        controls = res;
        setStarting(false);
      } catch {
        if (active) {
          setErrorMsg(t('ord_scan_cam_err'));
          setStarting(false);
        }
      }
    };

    startScanner();

    return () => {
      active = false;
      try {
        controls?.stop();
      } catch {
        // Ignore cleanup errors when camera is already stopped
      }
      const stream = videoRef.current?.srcObject as MediaStream | null | undefined;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onScan, t]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t('ord_scan_modal_title')}</h2>
            <p className="text-xs text-slate-500">{t('ord_scan_modal_hint')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative bg-slate-950 aspect-[4/3] w-full flex items-center justify-center overflow-hidden">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full object-cover"
          />

          {!errorMsg && !starting && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-36 w-64 rounded-lg border-2 border-blue-400 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]">
                <div className="absolute left-1/2 top-1/2 h-0.5 w-56 -translate-x-1/2 -translate-y-1/2 bg-blue-400/90" />
              </div>
            </div>
          )}

          {starting && !errorMsg && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-xs text-slate-200">
              <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
              <span>{t('ord_scan_cam_starting')}</span>
            </div>
          )}

          {errorMsg && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/95 px-6 text-center text-sm text-slate-200">
              <CameraOff className="h-8 w-8 text-red-400" />
              <p>{errorMsg}</p>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {t('close')}
          </button>
        </div>
      </div>
    </div>
  );
}
