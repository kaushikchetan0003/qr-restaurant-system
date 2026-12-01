export function formatCurrency(amount: number | string, currency = 'INR'): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  const safe = Number.isFinite(num) ? num : 0;

  if (currency === 'INR') {
    return `₹${safe.toFixed(safe % 1 === 0 ? 0 : 2)}`;
  }

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${currency} ${safe.toFixed(2)}`;
  }
}

export function formatElapsedMinutes(createdAt: string, nowMs: number): {
  label: string;
  minutes: number;
  tone: 'green' | 'amber' | 'red';
} {
  const createdMs = new Date(createdAt).getTime();
  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  const minutes = Math.floor(diffSec / 60);
  const seconds = diffSec % 60;

  const label =
    minutes >= 60
      ? `${Math.floor(minutes / 60)}h ${minutes % 60}m`
      : `${minutes}m ${seconds.toString().padStart(2, '0')}s`;

  const tone = minutes < 10 ? 'green' : minutes <= 20 ? 'amber' : 'red';
  return { label, minutes, tone };
}
