import { protocolSegments } from '@elbratec/shared';
import { cn } from '@/lib/cn';

/**
 * Plaqueta de identificação: números de protocolo e de série no estilo das plaquetas
 * gravadas de quadros elétricos. Segmentos separados por filetes, largura condensada,
 * numerais tabulares. Selecionável e copiável como texto contínuo.
 */
interface PlateProps {
  value: string;
  size?: 'sm' | 'md' | 'lg';
  /** Nome acessível (ex.: "Protocolo", "Número de série"). */
  label: string;
  className?: string;
}

const sizes = {
  sm: 'text-xs h-6',
  md: 'text-sm h-7',
  lg: 'text-lg h-10',
};

export function Plate({ value, size = 'md', label, className }: PlateProps) {
  const segments = protocolSegments(value) ?? value.split('-');
  return (
    <span
      aria-label={`${label} ${value}`}
      className={cn(
        'plate tabular inline-flex items-stretch overflow-hidden rounded-plate border border-line-strong bg-sunken font-display text-ink',
        sizes[size],
        className,
      )}
    >
      {segments.map((seg, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={cn(
            'flex items-center px-[0.55em] font-semibold tracking-[0.06em]',
            i > 0 && 'border-l border-line-strong',
            i === 0 && 'bg-ink text-surface',
          )}
          style={{ fontStretch: '72%' }}
        >
          {seg}
        </span>
      ))}
    </span>
  );
}
