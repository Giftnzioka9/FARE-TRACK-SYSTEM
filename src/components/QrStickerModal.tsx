import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, Printer, X } from 'lucide-react';
import { formatKES } from '../lib/validation';
import type { Vehicle } from '../types/matatu';

interface QrStickerModalProps {
  vehicle: Vehicle;
  ownerId: string;
  defaultFare?: number;
  onClose: () => void;
}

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
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const payUrl = buildPassengerPayUrl(vehicle, ownerId, defaultFare);

  useEffect(() => {
    let mounted = true;
    QRCode.toDataURL(payUrl, {
      width: 280,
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

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Passenger Fare QR Sticker
            </h3>
            <p className="text-xs text-slate-500">
              Passengers scan this code to pay directly into {vehicle.plateNumber}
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

        {/* Printable Sticker Card */}
        <div className="border border-slate-200 rounded-xl p-6 text-center bg-slate-50 space-y-3">
          <div className="text-xs font-semibold text-emerald-700">
            Scan to Pay Matatu Fare (M-Pesa)
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 tracking-tight">
            {vehicle.plateNumber}
          </div>
          <div className="text-xs text-slate-600">
            {vehicle.nickname} · {vehicle.routeName}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-3 inline-flex items-center justify-center mx-auto">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR code for ${vehicle.plateNumber}`}
                className="w-48 h-48"
              />
            ) : (
              <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-400">
                Generating QR...
              </div>
            )}
          </div>

          <div className="text-xs text-slate-600 font-mono tabular-nums">
            {vehicle.mpesaTill ? `${vehicle.mpesaTill} · ` : ''}
            Standard Fare {formatKES(defaultFare)}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Link Copied' : 'Copy Pay Link'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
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
