// Decorative hand of cards. Each card flips face-up on load, then bobs; hovering the hand fans it wider.
// Pure CSS (see "Home page flourishes" in globals.css), so it renders on the server.

const CARDS = [
  { value: '2', angle: -18, shift: -64 },
  { value: '3', angle: -6, shift: -22 },
  { value: '5', angle: 6, shift: 22 },
  { value: '8', angle: 18, shift: 64 },
];

export default function CardFan() {
  return (
    <div className="group relative h-40 w-56 mt-4 ml-2" aria-hidden="true">
      {CARDS.map((card, i) => (
        <div
          key={card.value}
          className="absolute bottom-0 left-1/2 -ml-[34px] origin-bottom transition-transform duration-500 ease-out [--spread:1] group-hover:[--spread:1.45]"
          style={{
            transform: `translateX(calc(${card.shift}px * var(--spread))) rotate(calc(${card.angle}deg * var(--spread)))`,
          }}
        >
          <div className="fan-bob [perspective:600px]" style={{ animationDelay: `${i * 0.6}s` }}>
            <div
              className="fan-flip relative w-[68px] h-24 [transform-style:preserve-3d]"
              style={{ animationDelay: `${0.4 + i * 0.12}s` }}
            >
              {/* Face */}
              <div className="absolute inset-0 rounded-xl bg-white dark:bg-[#212121] border border-slate-200 dark:border-[#404040] shadow-lg shadow-indigo-500/15 flex items-center justify-center [backface-visibility:hidden]">
                <span className="text-3xl font-black bg-gradient-to-br from-[#3b82f6] to-[#8b5cf6] bg-clip-text text-transparent">
                  {card.value}
                </span>
              </div>
              {/* Back */}
              <div className="absolute inset-0 rounded-xl bg-gradient-to-br from-[#3b82f6] to-[#8b5cf6] shadow-lg [backface-visibility:hidden] [transform:rotateY(180deg)] flex items-center justify-center">
                <div className="w-[calc(100%-12px)] h-[calc(100%-12px)] rounded-lg border border-white/40" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
