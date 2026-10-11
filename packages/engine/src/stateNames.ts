// Spec 0.12.3 nom-1: the names a player uses for a state that its official name does not contain ("China" for the
// Qing empire, "Inglaterra" for the United Kingdom). Used to find a state in what the player writes to the AI and in
// the AI's tool calls. pt-BR, as the player writes them.
import type { StateId } from '@mp/shared';

export const COMMON_NAMES: Record<StateId, string[]> = {
  CHN: ['China', 'Qing', 'Império Chinês'],
  GBR: ['Inglaterra', 'Grã-Bretanha', 'Britânia', 'Império Britânico'],
  OTT: ['Turquia', 'Otomanos', 'Porta'],
  RUS: ['Rússia'],
  AUS: ['Áustria', 'Habsburgo'],
  USA: ['EUA', 'América'],
  NLD: ['Holanda'],
  SAR: ['Piemonte', 'Sardenha'],
  SIC: ['Nápoles', 'Sicília'],
  PER: ['Irã', 'Qajar'],
  SIA: ['Tailândia'],
  BUR: ['Mianmar'],
  VNM: ['Vietnã', 'Annam', 'Dai Nam'],
  KOR: ['Coreia'],
  JAP: ['Japão'],
  EIC: ['Índia Britânica'],
};
