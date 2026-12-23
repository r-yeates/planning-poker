import { useState } from 'react';
import Icon from './Icon';

/** Cards while voting, an eye while spectating. Animates when the role changes, but not when it first appears. */
export default function RoleIcon({ isSpectating }: { isSpectating: boolean }) {
  const [shown, setShown] = useState(isSpectating);
  const [hasSwitched, setHasSwitched] = useState(false);
  if (shown !== isSpectating) {
    setShown(isSpectating);
    setHasSwitched(true);
  }

  const animation = isSpectating ? 'role-eye' : 'role-cards';
  return (
    <span key={animation} className={`inline-flex ${hasSwitched ? animation : ''}`}>
      <Icon name={isSpectating ? 'eye' : 'hand'} />
    </span>
  );
}
