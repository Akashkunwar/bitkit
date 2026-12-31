declare module '@jitsi/rnnoise-wasm/dist/rnnoise.js' {
  export type RnnoiseModule = {
    HEAPF32: Float32Array
    _malloc(bytes: number): number
    _free(pointer: number): void
    _rnnoise_create(model?: number): number
    _rnnoise_destroy(state: number): void
    _rnnoise_process_frame(state: number, output: number, input: number): number
  }
  export default function createRNNWasmModule(options?: { wasmBinary?: ArrayBuffer }): Promise<RnnoiseModule>
}
