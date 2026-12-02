import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Bus, Check, Copy, Download, ExternalLink, Printer, X } from 'lucide-react';
import { formatKES } from '../lib/validation';
import type { Vehicle } from '../types/matatu';

interface QrStickerModalProps {
  vehicle: Vehicle;
  ownerId: string;
  defaultFare?: number;
  onClose: () => void;
}

const STICKER_FARES = [50, 80, 100, 120, 150, 200];

export function buildPassengerPayUrl(
  vehicle: Vehicle,
  ownerId: string,
  defaultFare = 100
): string {
  const params = new URLSearchParams({
    pay: '1',
    o: ownerId,
    v: vehicle.id,
    p: vehicle.plateNumber,
    n: vehicle.nickname,
    r: vehicle.routeName,
    t: vehicle.mpesaTill || '',
    f: String(defaultFare),
  });
  return `${window.location.origin}/?${params.toString()}`;
}

export function QrStickerModal({
  vehicle,
  ownerId,
  defaultFare = 100,
  onClose,
}: QrStickerModalProps) {
  const [selectedFare, setSelectedFare] = useState(defaultFare);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const payUrl = buildPassengerPayUrl(vehicle, ownerId, selectedFare);

  useEffect(() => {
    let mounted = true;
    QRCode.toDataURL(payUrl, {
      width: 300,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (mounted) setQrDataUrl(url);
      })
      .catch(() => {
        if (mounted) setQrDataUrl('');
      });
    return () => {
      mounted = false;
    };
  }, [payUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(payUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `nauliledger_${vehicle.plateNumber.replace(/\s+/g, '_')}_KES${selectedFare}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Passenger Fare QR Sticker
            </h3>
            <p className="text-xs text-slate-500">
              Passengers scan to pay directly into {vehicle.plateNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Select Default Fare Preset for Sticker */}
        <div className="flex items-center justify-between gap-2 print:hidden">
          <span className="text-xs font-medium text-slate-600">Preset Fare:</span>
          <div className="flex flex-wrap gap-1">
            {STICKER_FARES.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setSelectedFare(f)}
                className={`px-2 py-1 text-xs font-mono font-medium rounded border cursor-pointer transition-colors ${
                  selectedFare === f
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Printable Colorful Matatu Window Sticker Card */}
        <div className="border-2 border-slate-900 rounded-xl overflow-hidden text-center bg-white">
          <div className="bg-slate-950 text-white px-4 py-3 space-y-1">
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-emerald-400">
              <Bus className="w-3.5 h-3.5" />
              <span>LIPA NA M-PESA · SCAN TO PAY FARE</span>
            </div>
            <div className="font-mono text-2xl font-bold tracking-tight text-white">
              {vehicle.plateNumber}
            </div>
            <div className="text-xs text-slate-300">
              {vehicle.nickname} · {vehicle.routeName}
            </div>
          </div>

          <div className="h-1.5 bg-gradient-to-r from-emerald-500 via-teal-500 to-amber-500" />

          <div className="p-5 bg-slate-50/70 space-y-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3 inline-flex items-center justify-center mx-auto">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${vehicle.plateNumber}`}
                  className="w-44 h-44"
                />
              ) : (
                <div className="w-44 h-44 flex items-center justify-center text-xs text-slate-400">
                  Generating QR...
                </div>
              )}
            </div>

            <div className="text-xs text-slate-700 font-mono font-semibold tabular-nums">
              {vehicle.mpesaTill ? `${vehicle.mpesaTill} · ` : ''}
              Standard Fare {formatKES(selectedFare)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 print:hidden">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={!qrDataUrl}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PNG</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>

          <a
            href={payUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
          >
            <span>Open Checkout</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
