import chilledIcon from '../assets/images/pool-icons/chilled.png';
import critDamageIcon from '../assets/images/pool-icons/critDamage.png';
import damageBossIcon from '../assets/images/pool-icons/damageBoss.png';
import lacerationIcon from '../assets/images/pool-icons/laceration.png';
import poisonedIcon from '../assets/images/pool-icons/poisoned.png';
import shieldDamageIcon from '../assets/images/pool-icons/shieldDamage.png';
import skillDamageIcon from '../assets/images/pool-icons/skillDamage.png';
import weakenedIcon from '../assets/images/pool-icons/weakened.png';

const POOL_ICON_MAP: Record<string, string> = {
  critDamage: critDamageIcon,
  weakened: weakenedIcon,
  chilled: chilledIcon,
  poisoned: poisonedIcon,
  shieldDamage: shieldDamageIcon,
  damageBoss: damageBossIcon,
  laceration: lacerationIcon,
  skillDamage: skillDamageIcon,
};

interface PoolIconProps {
  poolKey: string;
  label: string;
  className?: string;
}

export function PoolIcon({ poolKey, label, className = 'w-6 h-6' }: PoolIconProps) {
  const src = POOL_ICON_MAP[poolKey];
  if (!src) return null;

  return (
    <img
      src={src}
      alt={label}
      className={`${className} object-contain shrink-0 select-none drop-shadow-[0_0_1.5px_rgba(15,23,42,0.85)] dark:drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]`}
    />
  );
}
