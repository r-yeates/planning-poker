'use client';

import confetti from 'canvas-confetti';

const burst = (options: confetti.Options) => confetti({ ...options, disableForReducedMotion: true });

// Utility function for custom confetti effects
export const triggerVoteRevealConfetti = () => {
  // Planning poker themed confetti with card-like particles
  const colors = ['#3B82F6', '#8B5CF6', '#10B981', '#F59E0B', '#EF4444', '#EC4899'];
  
  // Multiple bursts to create a celebration effect across full width
  const burst1 = burst({
    particleCount: 80,
    angle: 60,
    spread: 55,
    origin: { x: 0, y: 1 },
    colors: colors,
    shapes: ['square', 'circle'],
    scalar: 1.2
  });

  const burst2 = burst({
    particleCount: 80,
    angle: 120,
    spread: 55,
    origin: { x: 1, y: 1 },
    colors: colors,
    shapes: ['square', 'circle'],
    scalar: 1.2
  });

  // Center burst with planning poker card numbers from bottom
  setTimeout(() => {
    burst({
      particleCount: 50,
      spread: 90,
      origin: { x: 0.5, y: 1 },
      colors: colors,
      shapes: ['square'],
      scalar: 0.8
    });
  }, 150);

  // Additional side bursts for fuller coverage
  setTimeout(() => {
    burst({
      particleCount: 40,
      angle: 75,
      spread: 45,
      origin: { x: 0.25, y: 1 },
      colors: colors,
      shapes: ['circle'],
      scalar: 0.9
    });
    
    burst({
      particleCount: 40,
      angle: 105,
      spread: 45,
      origin: { x: 0.75, y: 1 },
      colors: colors,
      shapes: ['circle'],
      scalar: 0.9
    });
  }, 200);

  // Final celebratory burst from bottom center with maximum spread
  setTimeout(() => {
    burst({
      particleCount: 40,
      spread: 140,
      startVelocity: 35,
      origin: { x: 0.5, y: 1 },
      colors: ['#FFD700', '#FFA500', '#FF6347'],
      scalar: 0.6
    });
  }, 300);

  return Promise.all([burst1, burst2]);
};
