import { motion } from 'motion/react';

export function PorscheShowcase() {
  return (
    <motion.div
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full overflow-hidden select-none"
    >
      {/* Ambient studio rim glow matching 21RT acid green & racing orange */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-10 top-1/2 -translate-y-1/2 h-[72%] opacity-35 blur-3xl"
        style={{
          background:
            'radial-gradient(ellipse 65% 55% at 62% 52%, rgba(158, 230, 0, 0.45), transparent 68%), radial-gradient(ellipse 45% 45% at 28% 58%, rgba(255, 106, 0, 0.38), transparent 70%)',
        }}
      />

      {/* Cropped strictly to top 3/4 Porsche GT3 studio view from attached livery sheet (1672x941 -> top 59%) */}
      <div className="relative w-full aspect-[1672/565] overflow-hidden rounded-sm">
        <img
          src="./assets/aistudio/file_000000008f9481f4b3da1b8b3aeb8e8c_bfaa7818.png"
          alt="Porsche 992 R GT3 livrée Twenty-One Racing Team vert acide, orange et blanc"
          referrerPolicy="no-referrer"
          className="w-full h-[168%] max-w-none object-cover object-top scale-[1.01] contrast-[1.06] saturate-[1.06]"
        />

        {/* Feathered edge vignette so the car emerges seamlessly on obsidian black */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, #07070A 0%, rgba(7,7,10,0.45) 7%, transparent 18%, transparent 86%, rgba(7,7,10,0.65) 95%, #07070A 100%), linear-gradient(180deg, rgba(7,7,10,0.55) 0%, transparent 16%, transparent 74%, #07070A 100%)',
          }}
        />
      </div>

      {/* Subtle floor reflection accent line */}
      <div
        aria-hidden="true"
        className="mx-auto mt-1 h-px w-[86%] bg-gradient-to-r from-transparent via-[#9EE600]/45 to-transparent"
      />
    </motion.div>
  );
}
