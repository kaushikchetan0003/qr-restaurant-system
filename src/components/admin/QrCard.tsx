'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { RestaurantTable } from '@/types/database';
import { Download, Printer, RefreshCw, Trash2, ExternalLink } from 'lucide-react';

interface QrCardProps {
  restaurantName: string;
  table: RestaurantTable;
  baseUrl: string;
  onRegenerate: (id: string) => void;
  onDelete: (id: string) => void;
  onReset: (id: string) => void;
}

export function QrCard({
  restaurantName,
  table,
  baseUrl,
  onRegenerate,
  onDelete,
  onReset,
}: QrCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const menuUrl = `${baseUrl}/menu?table=${encodeURIComponent(
    table.table_number
  )}&token=${encodeURIComponent(table.access_token)}`;

  useEffect(() => {
    QRCode.toDataURL(menuUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#1c1917', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [menuUrl]);

  function handleDownloadPng() {
    if (!qrDataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 420;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#e7e5e4';
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    ctx.fillStyle = '#ea580c';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(restaurantName, canvas.width / 2, 62);

    ctx.fillStyle = '#1c1917';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`TABLE ${table.table_number}`, canvas.width / 2, 108);

    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 60, 130, 300, 300);
      ctx.fillStyle = '#57534e';
      ctx.font = '16px sans-serif';
      ctx.fillText('Scan with Phone Camera to Order', canvas.width / 2, 470);

      const link = document.createElement('a');
      link.download = `${table.table_number}-QR.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    img.src = qrDataUrl;
  }

  function handlePrintCard() {
    const win = window.open('', '_blank', 'width=460,height=600');
    if (!win) return;
    win.document.write(`
      <html>
        <head>
          <title>Table ${table.table_number} QR</title>
          <style>
            body { font-family: system-ui, sans-serif; display:flex; align-items:center; justify-content:center; height:100vh; margin:0; }
            .card { border: 2px solid #d6d3d1; border-radius: 20px; padding: 28px; text-align:center; width: 320px; }
            h2 { margin:0; color:#ea580c; font-size:20px; }
            h1 { margin:6px 0 16px; font-size:32px; color:#1c1917; }
            img { width: 240px; height: 240px; }
            p { margin:14px 0 0; color:#57534e; font-size:14px; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>${restaurantName}</h2>
            <h1>TABLE ${table.table_number}</h1>
            <img src="${qrDataUrl}" />
            <p>Scan to view menu & place order</p>
          </div>
          <script>window.onload = () => { window.print(); }</script>
        </body>
      </html>
    `);
    win.document.close();
  }

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="text-center">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-stone-900">
            Table {table.table_number} ({table.capacity} seats)
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
              table.status === 'available'
                ? 'bg-stone-100 text-stone-600'
                : table.status === 'bill_requested'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-blue-100 text-blue-700'
            }`}
          >
            {table.status.replace('_', ' ')}
          </span>
        </div>

        <div className="mt-3 rounded-xl border border-stone-100 bg-stone-50 p-3">
          <p className="text-xs font-bold text-orange-600">{restaurantName}</p>
          <p className="text-sm font-black text-stone-900">
            TABLE {table.table_number}
          </p>
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt={`QR Code for Table ${table.table_number}`}
              className="mx-auto mt-2 h-40 w-40 rounded-lg bg-white p-1"
            />
          ) : (
            <div className="mx-auto mt-2 h-40 w-40 animate-pulse rounded-lg bg-stone-200" />
          )}
        </div>
      </div>

      <div className="mt-3 space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={handleDownloadPng}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-stone-900 px-2.5 py-2 text-xs font-semibold text-white hover:bg-stone-800"
          >
            <Download className="h-3.5 w-3.5" />
            PNG
          </button>
          <button
            onClick={handlePrintCard}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>

        <div className="flex items-center justify-between pt-1 text-xs">
          <a
            href={menuUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-orange-600 hover:underline"
          >
            Test Link
            <ExternalLink className="h-3 w-3" />
          </a>

          <div className="flex items-center gap-1">
            {table.status !== 'available' && (
              <button
                onClick={() => onReset(table.id)}
                className="rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                Reset
              </button>
            )}
            <button
              onClick={() => onRegenerate(table.id)}
              title="Regenerate Security Token"
              className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => onDelete(table.id)}
              title="Delete Table"
              className="rounded-lg p-1.5 text-red-500 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
