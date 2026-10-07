// Ten small original line-art vignettes for event illustrations (image keys from the engine).
// Drawn by hand as simple strokes in currentColor so they follow the theme.
import type { ReactNode } from 'react';

const Frame = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 240 120" className="vignette" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

const hatch = (x0: number, x1: number, y: number, step = 6, len = 4) => {
  const out: string[] = [];
  for (let x = x0; x < x1; x += step) out.push(`M${x} ${y}l${len} ${-len}`);
  return out.join('');
};

const V: Record<string, () => JSX.Element> = {
  court: () => (
    <Frame>
      <path d="M20 104H220" />
      <path d="M40 104V30M50 104V30M36 30h18M36 26h18" />
      <path d="M190 104V30M200 104V30M186 30h18M186 26h18" />
      <path d="M90 20q30-14 60 0v6H90z" />
      <path d="M96 26v40M144 26v40" strokeDasharray="2 3" />
      <path d="M104 104V64q16-10 32 0v40M100 78h40M108 64v-14q12-8 24 0v14" />
      <path d="M96 104l8-8h32l8 8" />
      <path d={hatch(60, 180, 112, 8, 3)} strokeWidth="0.8" />
      <path d="M70 104v-22a5 5 0 0 1 10 0v22M160 104v-22a5 5 0 0 1 10 0v22" />
    </Frame>
  ),
  battle: () => (
    <Frame>
      <path d="M10 100q40-18 80-6t70-10 70 6" />
      <path d="M10 108H230" />
      <path d="M60 92l22-8M70 96a8 8 0 1 0 0.1 0" />
      <path d="M86 82q10-12 4-24q14 4 20-6q8 10 20 6q-2 14 10 18" />
      <path d="M130 70q12-8 8-20q12 2 18-6" strokeDasharray="1 3" />
      <path d="M170 98V40l26 8-26 8" />
      <path d="M150 98l6-14 6 14M156 84v-10M152 76h8" />
      <path d="M182 98l5-12 5 12M187 86v-8" />
      <path d={hatch(20, 120, 116, 7, 3)} strokeWidth="0.8" />
    </Frame>
  ),
  port: () => (
    <Frame>
      <path d="M10 84H120V104H10" />
      <path d="M20 84V60h24v24M28 66h8M52 84V54h30v30M60 62h14M60 72h14" />
      <path d="M96 84V40l18 6M96 46l14 30" />
      <path d="M130 92q8 6 16 0t16 0 16 0 16 0 16 0 16 0" />
      <path d="M132 102q8 6 16 0t16 0 16 0 16 0 16 0 16 0" />
      <path d="M150 84h60l-8 8h-44zM170 84V24M196 84V34M170 30l-14 20h14M196 40l-12 16h12M170 40l22 2" />
    </Frame>
  ),
  parliament: () => (
    <Frame>
      <path d="M30 104H210M40 98h160M50 92h140" />
      <path d="M60 92V50M80 92V50M100 92V50M140 92V50M160 92V50M180 92V50" />
      <path d="M54 50h132M50 46h140L120 18z" />
      <path d="M112 92V66a8 8 0 0 1 16 0v26" />
      <path d="M120 18V6l12 3-12 3" />
      <circle cx="120" cy="34" r="5" />
    </Frame>
  ),
  church: () => (
    <Frame>
      <path d="M10 104H230" />
      <path d="M80 104V62l40-22 40 22v42" />
      <path d="M150 104V34l14-18 14 18v70M164 16V4M159 9h10" />
      <path d="M112 104V84a8 8 0 0 1 16 0v20" />
      <circle cx="120" cy="64" r="7" />
      <path d="M158 48h12M158 60h12" />
      <path d="M40 104V84M30 86q10-30 20 0zM200 104V88M192 90q8-26 16 0z" />
    </Frame>
  ),
  factory: () => (
    <Frame>
      <path d="M10 104H230" />
      <path d="M30 104V64l25 -14v14l25 -14v14l25-14v14l25-14v54" />
      <path d="M150 104V20h12v84M176 104V36h10v68" />
      <path d="M156 16q-6-10 4-14q10 2 6-6M181 32q-8-8 2-14q10 0 4-8" strokeDasharray="2 3" />
      <path d="M40 80h10M62 80h10M84 80h10M106 80h10M40 92h10M62 92h10M84 92h10M106 92h10" />
      <path d="M196 104V78h30v26M204 86h14" />
    </Frame>
  ),
  street: () => (
    <Frame>
      <path d="M10 106H230" />
      <path d="M14 106V40h30v66M50 106V30h34v76M170 106V36h28v70M204 106V46h28" />
      <path d="M22 50h6M34 50h6M22 66h6M34 66h6M58 42h6M72 42h6M58 58h6M72 58h6M178 48h6M188 48h6M178 64h6M188 64h6" />
      <path d="M92 106l10-18 14 6 12-10 14 8 12-4 8 18" />
      <path d="M100 94l8 4M120 90l10 6M140 92l6 6" />
      <path d="M126 86V44l26 6-26 8" />
    </Frame>
  ),
  palace: () => (
    <Frame>
      <path d="M10 104H230" />
      <path d="M20 104V64h200v40M20 64l10-8h180l10 8" />
      <path d="M96 56V40q24-26 48 0v16M120 14v-8" />
      <path d="M30 76h8M46 76h8M62 76h8M78 76h8M154 76h8M170 76h8M186 76h8M202 76h8M30 90h8M46 90h8M62 90h8M78 90h8M154 90h8M170 90h8M186 90h8M202 90h8" />
      <path d="M108 104V80a12 12 0 0 1 24 0v24" />
      <path d={hatch(40, 200, 114, 10, 3)} strokeWidth="0.8" />
    </Frame>
  ),
  ship: () => (
    <Frame>
      <path d="M10 92q10 6 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0" />
      <path d="M20 104q10 6 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0" />
      <path d="M44 84h150l-14 10H60z" />
      <path d="M96 84V20M150 84V26M96 26l-30 40h30M150 30l-26 36h26M96 36l34 0" />
      <path d="M120 84V58h12v26M122 54q-4-8 4-12q8-2 4-10" strokeDasharray="2 3" />
      <circle cx="112" cy="84" r="9" />
    </Frame>
  ),
  countryside: () => (
    <Frame>
      <path d="M10 80q50-24 110-6t110-8" />
      <path d="M10 104q60-20 120-4t100-6" />
      <path d="M30 92l40-6M40 98l50-8M120 96l60-6M130 102l70-6" strokeWidth="0.8" />
      <path d="M170 76V50l8-8 8 8v26M178 42l-14-14M178 42l14-14M178 42l-14 14M178 42l14 14" />
      <path d="M60 78V64l14-10 14 10v14M70 78v-8h8v8" />
      <circle cx="210" cy="24" r="8" />
    </Frame>
  ),
};

export function Vignette({ image }: { image?: string }) {
  const Comp = V[image ?? ''] ?? V.countryside;
  return <Comp />;
}
