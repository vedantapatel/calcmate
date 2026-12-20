'use client';

import { useEffect, useState } from 'react';
import { animate } from 'framer-motion';

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  className?: string;
}

export function AnimatedNumber({
  value,
  decimals = 2,
  className,
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState<string>(
    Number.isFinite(value) ? value.toFixed(decimals) : '0.00'
  );

  useEffect(() => {
    if (!Number.isFinite(value)) return;
    const startVal = Number.parseFloat(display) || 0;
    const controls = animate(startVal, value, {
      duration: 0.35,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        setDisplay(latest.toFixed(decimals));
      },
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, decimals]);

  return <span className={className}>{display}</span>;
}
