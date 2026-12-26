const SATUAN = [
  '',
  'Satu',
  'Dua',
  'Tiga',
  'Empat',
  'Lima',
  'Enam',
  'Tujuh',
  'Delapan',
  'Sembilan',
  'Sepuluh',
  'Sebelas',
];

function convertBelowTrillion(n: number): string {
  const num = Math.floor(Math.abs(n));
  if (num < 12) return SATUAN[num];
  if (num < 20) return `${convertBelowTrillion(num - 10)} Belas`;
  if (num < 100) {
    const rest = num % 10;
    return `${convertBelowTrillion(Math.floor(num / 10))} Puluh${rest ? ' ' + convertBelowTrillion(rest) : ''}`;
  }
  if (num < 200) {
    const rest = num - 100;
    return `Seratus${rest ? ' ' + convertBelowTrillion(rest) : ''}`;
  }
  if (num < 1000) {
    const rest = num % 100;
    return `${convertBelowTrillion(Math.floor(num / 100))} Ratus${rest ? ' ' + convertBelowTrillion(rest) : ''}`;
  }
  if (num < 2000) {
    const rest = num - 1000;
    return `Seribu${rest ? ' ' + convertBelowTrillion(rest) : ''}`;
  }
  if (num < 1_000_000) {
    const rest = num % 1000;
    return `${convertBelowTrillion(Math.floor(num / 1000))} Ribu${rest ? ' ' + convertBelowTrillion(rest) : ''}`;
  }
  if (num < 1_000_000_000) {
    const rest = num % 1_000_000;
    return `${convertBelowTrillion(Math.floor(num / 1_000_000))} Juta${rest ? ' ' + convertBelowTrillion(rest) : ''}`;
  }
  if (num < 1_000_000_000_000) {
    const rest = num % 1_000_000_000;
    return `${convertBelowTrillion(Math.floor(num / 1_000_000_000))} Miliar${rest ? ' ' + convertBelowTrillion(rest) : ''}`;
  }
  const rest = num % 1_000_000_000_000;
  return `${convertBelowTrillion(Math.floor(num / 1_000_000_000_000))} Triliun${rest ? ' ' + convertBelowTrillion(rest) : ''}`;
}

export function terbilangRupiah(value: number): string {
  const rounded = Math.round(Number(value || 0));
  if (!Number.isFinite(rounded) || rounded === 0) return '# Nol Rupiah #';
  const prefix = rounded < 0 ? 'Minus ' : '';
  const words = convertBelowTrillion(Math.abs(rounded)).replace(/\s+/g, ' ').trim();
  return `# ${prefix}${words} Rupiah #`;
}
