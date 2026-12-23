import { memo, useMemo } from 'react';
import { tokenizeTickerValue } from '../geo/tickerMath';

interface AnimatedTelemetryNumberProps {
  value: string | number;
  className?: string;
  testId?: string;
  variant?: 'inline' | 'drum';
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * Avionics-grade tabular number ticker: animates individual digits along vertical
 * compositor strips (`transform: translate3d`) when telemetry values step up or down.
 */
export const AnimatedTelemetryNumber = memo(function AnimatedTelemetryNumber({
  value,
  className = '',
  testId,
  variant = 'inline',
}: AnimatedTelemetryNumberProps) {
  const formatted = String(value);
  const tokens = useMemo(() => tokenizeTickerValue(formatted), [formatted]);
  const isDrum = variant === 'drum';
  const viewportCls = isDrum ? 'ticker-digit-viewport-drum' : 'ticker-digit-viewport';
  const stripCls = isDrum ? 'ticker-digit-strip-drum' : 'ticker-digit-strip';
  const cellCls = isDrum ? 'ticker-digit-cell-drum' : 'ticker-digit-cell';

  return (
    <span
      data-testid={testId}
      data-ticker-variant={variant}
      data-value={formatted}
      aria-label={formatted}
      className={`inline-flex items-baseline font-mono-tabular ${className}`}
    >
      <span className="sr-only">{formatted}</span>
      {tokens.map((tok) =>
        tok.kind === 'digit' ? (
          <span key={tok.key} aria-hidden="true" className={viewportCls}>
            <span
              className={stripCls}
              style={{ transform: `translate3d(0, -${tok.digit * 10}%, 0)` }}
            >
              {DIGITS.map((d) => (
                <span key={d} className={cellCls}>
                  {d}
                </span>
              ))}
            </span>
          </span>
        ) : (
          <span key={tok.key} aria-hidden="true" className="leading-[1.15] whitespace-pre">
            {tok.char === ' ' ? '\u00A0' : tok.char}
          </span>
        ),
      )}
    </span>
  );
});
