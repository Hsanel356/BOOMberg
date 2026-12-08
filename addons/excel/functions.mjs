import { fetchHistory, historyRows, InputError, quoteValue } from './data.mjs';

export function registerCustomFunctions(runtime) {
  const wrap = (handler) => async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      const code = error instanceof InputError ? runtime.ErrorCode.invalidValue : runtime.ErrorCode.notAvailable;
      return new runtime.Error(code, error.message);
    }
  };
  runtime.associate('QUOTE', wrap(quoteValue));
  runtime.associate('HISTORY', wrap(async (symbol, range) => historyRows(await fetchHistory(symbol, range))));
}

if (globalThis.CustomFunctions) {
  registerCustomFunctions(globalThis.CustomFunctions);
} else if (globalThis.Office) {
  globalThis.Office.onReady(() => {
    if (globalThis.CustomFunctions) registerCustomFunctions(globalThis.CustomFunctions);
  });
}
