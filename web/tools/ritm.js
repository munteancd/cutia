// Sunet mai rar sau mai repede fără să se schimbe tonul (și invers): Signalsmith Stretch (MIT), ca nod de Web Audio.
// Nodul primește mostrele cu addBuffers([...canale]) și se comandă cu schedule({ output, active, input, rate, semitones, loopStart, loopEnd }).
const LIB = "https://cdn.jsdelivr.net/npm/signalsmith-stretch@1.3.2/SignalsmithStretch.mjs";
export async function stretcher(ctx, channels = 2) {
  const make = (await import(LIB)).default;
  return make(ctx, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [channels] });
}
