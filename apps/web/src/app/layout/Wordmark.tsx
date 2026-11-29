import { brand } from '@elbratec/brand';
import { cn } from '@/lib/cn';

/**
 * Assinatura textual PROVISÓRIA (não é logomarca). Quando a logomarca oficial chegar,
 * defina brand.logo em packages/brand/src/index.ts e este componente passa a exibi-la.
 */
export function Wordmark({
  tone = 'default',
  compact = false,
}: {
  tone?: 'default' | 'onBrand';
  compact?: boolean;
}) {
  if (brand.logo.light) {
    return <img src={brand.logo.light} alt={brand.logo.alt} className="h-7 w-auto" />;
  }
  return (
    <span
      className={cn(
        'flex flex-col leading-none',
        tone === 'onBrand' ? 'text-nav-text' : 'text-ink',
      )}
    >
      <span
        className="font-display text-xl font-bold tracking-[0.01em]"
        style={{ fontStretch: '78%' }}
      >
        {brand.name}
      </span>
      {compact ? null : (
        <span className={cn('mt-1 text-xs', tone === 'onBrand' ? 'text-nav-muted' : 'text-muted')}>
          {brand.productName}
        </span>
      )}
    </span>
  );
}
