// Campaign memory instructions shared by every function that may propose notes (docs/DECISIONS.md).
// Each call is stateless: the engine renders the relevant memory into the prompt and stores what the model
// proposes in `memory`, after validation.

export const MEMORY_OUTPUT = `- memory?: até 3 notas { scope, text } para a memória da campanha (ver [MEMÓRIA])`;

export function memoryInstruction(allowedScopes: string): string {
  return `[MEMÓRIA]
Você não guarda nada entre chamadas: tudo o que sabe desta campanha está neste pedido, inclusive a "memória da campanha" quando houver. Em \`memory\`, registre até 3 fatos duradouros que uma chamada futura precisará saber e que o registro de eventos não guarda: promessas, rancores, segredos, intenções, fios narrativos que você abriu, como alguém passou a ver outra pessoa. Cada nota tem \`scope\` (${allowedScopes}) e \`text\` (uma frase, até 280 caracteres, em português do Brasil). Use somente ids presentes neste pedido. Não repita o que já está na memória. Deixe a lista vazia quando nada merecer ser lembrado.`;
}
